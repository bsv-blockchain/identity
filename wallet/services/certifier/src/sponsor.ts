import { createHash } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { P2PKH, PublicKey, Random, Utils, type WalletInterface } from '@bsv/sdk'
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

type Entry = { key: string; sod: string; day: number } | { pair: string; payment: Payment }

/**
 * Single-writer ledger. Reserve before calling the wallet. A missing receipt
 * can mean a broadcast succeeded, so never retry the spend. Only return a
 * saved remittance after /verify reauthenticates the same holder and SOD.
 */
export class Sponsor {
  private readonly keys = new Set<string>()
  private readonly sods = new Set<string>()
  private readonly days = new Map<number, number>()
  private readonly receipts = new Map<string, Payment | null>()
  private readonly pending = new Map<string, Promise<Payment | null>>()
  private unavailable = false

  constructor(
    private readonly wallet: WalletInterface,
    private readonly now: () => number = Date.now,
    private readonly path?: string
  ) {
    if (!path) return
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    if (!existsSync(path)) return
    const lines = readFileSync(path, 'utf8').split('\n')
    if (lines.pop() !== '') throw new Error('Incomplete sponsorship ledger')
    for (const line of lines) this.apply(JSON.parse(line))
  }

  private apply(entry: Entry) {
    const invalid = new Error('Invalid sponsorship ledger')
    if ('payment' in entry) {
      const p = entry.payment
      if (this.receipts.get(entry.pair) !== null || !Array.isArray(p?.tx) || !p.tx.length ||
          !p.tx.every(b => Number.isInteger(b) && b >= 0 && b <= 255) || p.outputIndex !== 0 ||
          !p.derivationPrefix || !p.derivationSuffix || !p.senderIdentityKey) throw invalid
      this.receipts.set(entry.pair, p)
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
    try {
      if (this.path) {
        const fd = openSync(this.path, 'a', 0o600)
        try {
          writeFileSync(fd, JSON.stringify(entry) + '\n')
          fsyncSync(fd)
        } finally { closeSync(fd) }
      }
      this.apply(entry)
    } catch (error) {
      this.unavailable = true
      throw error
    }
  }

  async pay(identityKey: string, sodDigest: string): Promise<Payment | null> {
    const day = Math.floor(this.now() / DAY_MS)
    const key = index('holder', identityKey)
    const sod = index('document', sodDigest)
    const pair = key + sod
    const running = this.pending.get(pair)
    if (running) return running
    if (this.keys.has(key) || this.sods.has(sod)) return this.receipts.get(pair) ?? null
    if (this.unavailable || (this.days.get(day) ?? 0) + SPONSOR_SATS > DAILY_CAP_SATS) return null
    try {
      this.append({ key, sod, day })
    } catch {
      log.info('sponsor.ledger-unavailable', {})
      return null
    }
    const result = this.send(identityKey).then(payment => {
      this.append({ pair, payment })
      log.info('sponsor.paid', { identityKey })
      return payment
    }).catch(() => {
      log.info('sponsor.failed', { identityKey })
      return null
    }).finally(() => this.pending.delete(pair))
    this.pending.set(pair, result)
    return result
  }

  private async send(holder: string): Promise<Payment> {
    const derivationPrefix = Utils.toBase64(Random(16))
    const derivationSuffix = Utils.toBase64(Random(16))
    const { publicKey } = await this.wallet.getPublicKey({
      protocolID: BRC29_PROTOCOL_ID,
      keyID: `${derivationPrefix} ${derivationSuffix}`,
      counterparty: holder
    })
    const { publicKey: senderIdentityKey } = await this.wallet.getPublicKey({ identityKey: true })
    const { tx } = await this.wallet.createAction({
      description: 'Identity verification sponsorship',
      outputs: [
        {
          satoshis: SPONSOR_SATS,
          lockingScript: new P2PKH().lock(PublicKey.fromString(publicKey).toAddress()).toHex(),
          outputDescription: 'Sponsored holder payment',
          customInstructions: JSON.stringify({ derivationPrefix, derivationSuffix, payee: holder })
        }
      ],
      options: { randomizeOutputs: false, acceptDelayedBroadcast: false }
    })
    if (!tx?.length) throw new Error('no transaction')
    return { tx: Array.from(tx), derivationPrefix, derivationSuffix, senderIdentityKey, outputIndex: 0 }
  }
}
