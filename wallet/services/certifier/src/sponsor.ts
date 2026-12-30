import { createHash } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { dirname } from 'node:path'
import { P2PKH, PublicKey, Random, Transaction, Utils, type WalletInterface } from '@bsv/sdk'
import { log } from './log'

export const SPONSOR_SATS = 1000
export const DAILY_CAP_SATS = 50_000

/** BRC-29 payment protocol ID ("Simple Authenticated BSV P2PKH Payment Protocol"). */
export const BRC29_PROTOCOL_ID: [2, string] = [2, '3241645161d8']

/**
 * What the holder's wallet needs for `internalizeAction` with protocol 'wallet payment':
 * `tx` is AtomicBEEF, the rest is the BRC-29 paymentRemittance plus the output index.
 */
export type Payment = {
  tx: number[]
  derivationPrefix: string
  derivationSuffix: string
  senderIdentityKey: string
  outputIndex: 0
}

const DAY_MS = 86_400_000

function index(kind: string, value: string) {
  return createHash('sha256').update(kind).update('\0').update(value).digest('hex')
}

class LedgerBusy extends Error {}

type Draft = { txid: string; payment: Payment }
type Entry = { key: string; sod: string; day: number } | { pair: string; payment: Payment; txid?: string }
  | { pair: string; submitted: string }

/**
 * Reserve, prepare with noSend, flush the remittance, then submit that
 * exact transaction. A reservation without a draft is never spent again.
 * Older receipts without txid were already sent by the previous version.
 */
export class Sponsor {
  private readonly keys = new Set<string>()
  private readonly sods = new Set<string>()
  private readonly days = new Map<number, number>()
  private readonly receipts = new Map<string, Payment | null>()
  private readonly drafts = new Map<string, Draft>()
  private readonly pending = new Map<string, Promise<Payment | null>>()
  private unavailable = false
  private size = 0

  constructor(
    private readonly wallet: WalletInterface,
    private readonly now: () => number = Date.now,
    private readonly path?: string
  ) {
    if (!path) return
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    this.exclusive(() => {})
  }

  // A short exclusive filesystem operation serializes writers, including
  // overlapping restarts. Never keep a lock across a wallet/network call.
  private exclusive<T>(work: () => T): T {
    if (!this.path) return work()
    const lock = this.path + '.lock'
    let fd: number
    try {
      fd = openSync(lock, 'wx', 0o600)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new LedgerBusy('Sponsorship ledger is locked')
      throw error
    }
    try {
      const size = existsSync(this.path) ? statSync(this.path).size : 0
      if (size < this.size) throw new Error('Sponsorship ledger was truncated')
      if (size > this.size) {
        const lines = readFileSync(this.path).subarray(this.size).toString('utf8').split('\n')
        if (lines.pop() !== '') throw new Error('Incomplete sponsorship ledger')
        for (const line of lines) this.apply(JSON.parse(line))
        this.size = size
      }
      return work()
    } finally {
      closeSync(fd)
      unlinkSync(lock)
    }
  }

  private apply(entry: Entry) {
    const invalid = new Error('Invalid sponsorship ledger')
    if ('submitted' in entry) {
      const draft = this.drafts.get(entry.pair)
      if (!draft || entry.submitted !== draft.txid) throw invalid
      this.receipts.set(entry.pair, draft.payment)
      this.drafts.delete(entry.pair)
    } else if ('payment' in entry) {
      const p = entry.payment
      if (this.receipts.get(entry.pair) !== null || this.drafts.has(entry.pair) ||
          !Array.isArray(p?.tx) || !p.tx.length || !p.tx.every(b => Number.isInteger(b) && b >= 0 && b <= 255) ||
          p.outputIndex !== 0 || !p.derivationPrefix || !p.derivationSuffix || !p.senderIdentityKey) throw invalid
      if (entry.txid === undefined) this.receipts.set(entry.pair, p)
      else {
        if (!/^[a-f0-9]{64}$/.test(entry.txid) || Transaction.fromAtomicBEEF(p.tx).id('hex') !== entry.txid) throw invalid
        this.drafts.set(entry.pair, { txid: entry.txid, payment: p })
      }
    } else {
      const { key, sod, day } = entry
      if (![key, sod].every(v => /^[0-9a-f]{64}$/.test(v)) || !Number.isSafeInteger(day) ||
          this.keys.has(key) || this.sods.has(sod)) throw invalid
      this.keys.add(key)
      this.sods.add(sod)
      this.receipts.set(key + sod, null)
      this.days.set(day, (this.days.get(day) ?? 0) + SPONSOR_SATS)
    }
  }

  private append(entry: Entry) {
    if (this.path) {
      const fd = openSync(this.path, 'a', 0o600)
      const line = JSON.stringify(entry) + '\n'
      try {
        writeFileSync(fd, line)
        fsyncSync(fd)
        if (this.size === 0) {
          const directory = openSync(dirname(this.path), 'r')
          try { fsyncSync(directory) } finally { closeSync(directory) }
        }
        this.size += Buffer.byteLength(line)
      } finally { closeSync(fd) }
    }
    this.apply(entry)
  }

  private async write<T>(work: () => T) {
    for (let attempt = 0; ; attempt++) {
      if (this.unavailable) throw new Error('Sponsorship paused')
      try {
        return this.exclusive(work)
      } catch (error) {
        if (error instanceof LedgerBusy) {
          if (attempt === 5) throw error
          await delay(10 * (attempt + 1))
          continue
        }
        this.unavailable = true
        log.info('sponsor.ledger-unavailable', {})
        throw error
      }
    }
  }

  private eligible(key: string, sod: string, day: number) {
    return !this.keys.has(key) && !this.sods.has(sod) &&
      (this.days.get(day) ?? 0) + SPONSOR_SATS <= DAILY_CAP_SATS
  }

  isPending(identityKey: string, sodDigest: string) {
    const key = index('holder', identityKey)
    const sod = index('document', sodDigest)
    const pair = key + sod
    // An eligible request without a reservation may have timed out
    // waiting for another writer. Never present that as a denial.
    return this.receipts.get(pair) === null || (!this.receipts.has(pair) &&
      (this.unavailable || this.eligible(key, sod, Math.floor(this.now() / DAY_MS))))
  }

  async pay(identityKey: string, sodDigest: string): Promise<Payment | null> {
    const key = index('holder', identityKey)
    const sod = index('document', sodDigest)
    const pair = key + sod
    const running = this.pending.get(pair)
    if (running) return running
    const result = this.processPayment(identityKey, key, sod, pair).catch(() => {
      log.info('sponsor.failed', { identityKey })
      return null
    }).finally(() => this.pending.delete(pair))
    this.pending.set(pair, result)
    return result
  }

  private async processPayment(holder: string, key: string, sod: string, pair: string) {
    // Key lookup cannot spend. Recheck eligibility under the writer lock
    // after that fallible work and reserve immediately before createAction.
    const eligible = await this.write(() => this.eligible(key, sod, Math.floor(this.now() / DAY_MS)))
    const plan = eligible ? await this.plan(holder) : undefined
    const reserved = plan && await this.write(() => {
      const day = Math.floor(this.now() / DAY_MS)
      if (!this.eligible(key, sod, day)) return false
      this.append({ key, sod, day })
      return true
    })
    if (plan && reserved) {
      const draft = await this.prepare(holder, plan)
      await this.write(() => this.append({ pair, ...draft }))
    }
    const draft = this.drafts.get(pair)
    if (!draft) return this.receipts.get(pair) ?? null
    const { sendWithResults } = await this.wallet.createAction({
      description: 'Submit identity sponsorship',
      options: { sendWith: [draft.txid], acceptDelayedBroadcast: false }
    })
    const matching = sendWithResults?.filter(r => r.txid === draft.txid)
    if (matching?.length !== 1 || matching[0]?.status !== 'unproven') return null
    await this.write(() => {
      if (this.drafts.has(pair)) this.append({ pair, submitted: draft.txid })
    })
    log.info('sponsor.paid', { identityKey: holder })
    return this.receipts.get(pair) ?? null
  }

  private async plan(holder: string) {
    const derivationPrefix = Utils.toBase64(Random(16))
    const derivationSuffix = Utils.toBase64(Random(16))
    const { publicKey } = await this.wallet.getPublicKey({
      protocolID: BRC29_PROTOCOL_ID,
      keyID: `${derivationPrefix} ${derivationSuffix}`,
      counterparty: holder
    })
    const { publicKey: senderIdentityKey } = await this.wallet.getPublicKey({ identityKey: true })
    const lockingScript = new P2PKH().lock(PublicKey.fromString(publicKey).toAddress()).toHex()
    if (!senderIdentityKey) throw new Error('Missing sponsor identity')
    return { derivationPrefix, derivationSuffix, senderIdentityKey, lockingScript }
  }

  private async prepare(holder: string, plan: Awaited<ReturnType<Sponsor['plan']>>): Promise<Draft> {
    const { derivationPrefix, derivationSuffix, senderIdentityKey, lockingScript } = plan
    const { tx, txid } = await this.wallet.createAction({
      description: 'Identity verification sponsorship',
      outputs: [
        {
          satoshis: SPONSOR_SATS,
          lockingScript,
          outputDescription: 'Sponsored holder payment',
          customInstructions: JSON.stringify({ derivationPrefix, derivationSuffix, payee: holder })
        }
      ],
      options: { noSend: true, randomizeOutputs: false }
    })
    if (!senderIdentityKey || !tx?.length || !Array.from(tx).every(b => Number.isInteger(b) && b >= 0 && b <= 255) ||
        !txid || !/^[a-f0-9]{64}$/.test(txid)) throw new Error('no transaction')
    const transaction = Transaction.fromAtomicBEEF(tx)
    if (transaction.id('hex') !== txid || transaction.outputs[0]?.satoshis !== SPONSOR_SATS ||
        transaction.outputs[0].lockingScript.toHex() !== lockingScript) throw new Error('Unexpected sponsor transaction')
    return { txid, payment: { tx: Array.from(tx), derivationPrefix, derivationSuffix, senderIdentityKey, outputIndex: 0 } }
  }
}
