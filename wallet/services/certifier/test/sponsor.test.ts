import { mkdtempSync, readFileSync, rmSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { P2PKH, PrivateKey, ProtoWallet, PublicKey, Random, Utils } from '@bsv/sdk'
import { describe, expect, it, vi } from 'vitest'
import { DAILY_CAP_SATS, SPONSOR_SATS, Sponsor } from '../src/sponsor'
import { draftPayment, FakeWallet } from './fakeWallet'

const holderKey = () => PrivateKey.fromRandom().toPublicKey().toString()
const spends = (wallet: FakeWallet) => wallet.createAction.mock.calls.filter(([args]) => !args.options?.sendWith)
const sod = () => Utils.toHex(Random(32))

describe('Sponsor', () => {
  it('retries key lookup after restart without stranding a reservation', async () => {
    const w = new FakeWallet()
    const file = join(mkdtempSync(join(tmpdir(), 'sponsor-')), 'ledger')
    const key = holderKey()
    const doc = sod()
    vi.spyOn(w, 'getPublicKey').mockRejectedValueOnce(new Error('offline'))
    const s = new Sponsor(w.asWallet(), Date.now, file)
    expect(await s.pay(key, doc)).toBeNull()
    expect(s.isPending(key, doc)).toBe(true)
    expect(w.createAction).not.toHaveBeenCalled()
    expect(await new Sponsor(w.asWallet(), Date.now, file).pay(key, doc)).not.toBeNull()
    expect(spends(w)).toHaveLength(1)
  })

  it('uses the agreed amounts', () => {
    expect(SPONSOR_SATS).toBe(1000)
    expect(DAILY_CAP_SATS).toBe(50_000)
  })

  it('pays once per identity key', async () => {
    const w = new FakeWallet()
    const s = new Sponsor(w.asWallet())
    const k = holderKey()
    expect(await s.pay(k, sod())).not.toBeNull()
    expect(await s.pay(k, sod())).toBeNull()
    expect(spends(w)).toHaveLength(1)
    expect(await s.pay(holderKey(), sod())).not.toBeNull()
    expect(spends(w)).toHaveLength(2)
  })

  it('does not pay twice for concurrent calls with the same key', async () => {
    const w = new FakeWallet()
    const s = new Sponsor(w.asWallet())
    const k = holderKey()
    const results = await Promise.all([s.pay(k, sod()), s.pay(k, sod()), s.pay(k, sod())])
    expect(results.filter((r) => r !== null)).toHaveLength(1)
    expect(spends(w)).toHaveLength(1)
  })

  it('refuses past daily cap', async () => {
    let now = Date.UTC(2026, 10, 30, 10)
    const w = new FakeWallet()
    const s = new Sponsor(w.asWallet(), () => now)
    const perDay = DAILY_CAP_SATS / SPONSOR_SATS
    for (let i = 0; i < perDay; i++) expect(await s.pay(holderKey(), sod())).not.toBeNull()
    expect(await s.pay(holderKey(), sod())).toBeNull()
    expect(spends(w)).toHaveLength(perDay)

    now = Date.UTC(2026, 11, 1, 0, 0, 1) // next UTC day
    expect(await s.pay(holderKey(), sod())).not.toBeNull()
  })

  it('makes a BRC-29 payment the holder can derive, returning AtomicBEEF and remittance', async () => {
    const server = new FakeWallet()
    const holderPriv = PrivateKey.fromRandom()
    const holder = new ProtoWallet(holderPriv)
    const holderIdentity = holderPriv.toPublicKey().toString()
    const serverIdentity = (await server.getPublicKey({ identityKey: true })).publicKey

    const p = await new Sponsor(server.asWallet()).pay(holderIdentity, sod())
    expect(p).not.toBeNull()
    expect(p!.outputIndex).toBe(0)
    expect(p!.senderIdentityKey).toBe(serverIdentity)
    // base64, as internalizeAction's paymentRemittance requires
    expect(Utils.toBase64(Utils.toArray(p!.derivationPrefix, 'base64'))).toBe(p!.derivationPrefix)
    expect(Utils.toBase64(Utils.toArray(p!.derivationSuffix, 'base64'))).toBe(p!.derivationSuffix)

    const args = server.createAction.mock.calls[0]![0]
    expect(args.options?.randomizeOutputs).toBe(false)
    expect(args.options?.noSend).toBe(true)
    expect(p!.tx).toEqual(draftPayment(args).tx)
    expect(server.createAction.mock.calls[1]?.[0].options?.sendWith).toEqual([draftPayment(args).txid])
    expect(args.outputs).toHaveLength(1)
    expect(args.outputs![0]!.satoshis).toBe(SPONSOR_SATS)
    expect(args.outputs![0]!.basket).toBeUndefined()
    expect(args.inputs).toBeUndefined()

    // Holder side of BRC-29: derive own key for the sender as counterparty.
    const { publicKey } = await holder.getPublicKey({
      protocolID: [2, '3241645161d8'],
      keyID: `${p!.derivationPrefix} ${p!.derivationSuffix}`,
      counterparty: p!.senderIdentityKey,
      forSelf: true
    })
    const expected = new P2PKH().lock(PublicKey.fromString(publicKey).toAddress()).toHex()
    expect(args.outputs![0]!.lockingScript).toBe(expected)
  })

  it('keeps the key reserved after a failed createAction (no retry payment)', async () => {
    const w = new FakeWallet()
    w.createAction.mockRejectedValueOnce(new Error('insufficient funds'))
    const s = new Sponsor(w.asWallet())
    const k = holderKey()
    expect(await s.pay(k, sod())).toBeNull()
    expect(await s.pay(k, sod())).toBeNull()
    expect(spends(w)).toHaveLength(1)
  })

  it('keeps the SOD reserved after a failed createAction', async () => {
    const w = new FakeWallet()
    w.createAction.mockRejectedValueOnce(new Error('broadcast failed'))
    const s = new Sponsor(w.asWallet())
    const d = sod()
    expect(await s.pay(holderKey(), d)).toBeNull()
    expect(await s.pay(holderKey(), d)).toBeNull()
    expect(spends(w)).toHaveLength(1)
  })

  it('pays once per SOD digest, whatever the identity key', async () => {
    const w = new FakeWallet()
    const s = new Sponsor(w.asWallet())
    const d = sod()
    expect(await s.pay(holderKey(), d)).not.toBeNull()
    expect(await s.pay(holderKey(), d)).toBeNull()
    expect(spends(w)).toHaveLength(1)
  })

  it('returns null when the wallet returns no transaction', async () => {
    const w = new FakeWallet()
    w.createAction.mockResolvedValueOnce({ txid: 'ab'.repeat(32) })
    expect(await new Sponsor(w.asWallet()).pay(holderKey(), sod())).toBeNull()
  })

  it('does not submit a draft with an unexpected output or transaction ID', async () => {
    const w = new FakeWallet()
    w.createAction.mockImplementationOnce(async args => ({ ...draftPayment(args), txid: 'ab'.repeat(32) }))
      .mockImplementationOnce(async args => draftPayment({ ...args, outputs: [{ ...args.outputs![0]!, satoshis: 2 }] }))
    const sponsor = new Sponsor(w.asWallet())
    for (let i = 0; i < 2; i++) expect(await sponsor.pay(holderKey(), sod())).toBeNull()
    expect(w.createAction).toHaveBeenCalledTimes(2)
    expect(spends(w)).toHaveLength(2)
  })

  it('serializes competing writers that each started with an empty ledger', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sponsor-'))
    try {
      const w = new FakeWallet()
      const open = () => new Sponsor(w.asWallet(), Date.now, join(dir, 'ledger'))
      const a = open()
      const b = open()
      const k = holderKey()
      const d = sod()
      const result = await Promise.all([a.pay(k, d), b.pay(k, d)])
      expect(result[0]).not.toBeNull()
      expect(await b.pay(k, d)).toEqual(result[0])
      expect(await open().pay(k, d)).toEqual(result[0])
      expect(spends(w)).toHaveLength(1)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('leaves an interrupted reservation pending and never sends an unrecorded draft', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sponsor-'))
    try {
      const w = new FakeWallet()
      const path = join(dir, 'ledger')
      const open = () => new Sponsor(w.asWallet(), Date.now, path)
      const k = holderKey()
      const d = sod()
      const first = open()
      w.createAction.mockImplementationOnce(async args => {
        appendFileSync(path + '.lock', '')
        return draftPayment(args)
      })
      expect(await first.pay(k, d)).toBeNull()
      expect(first.isPending(k, d)).toBe(true)
      expect(open).toThrow('locked')
      rmSync(path + '.lock')
      const second = open()
      expect(await second.pay(k, d)).toBeNull()
      expect(second.isPending(k, d)).toBe(true)
      expect(w.createAction).toHaveBeenCalledTimes(1)
      expect(await first.pay(holderKey(), sod())).not.toBeNull()
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('persists the signed receipt before submission and retries only that transaction', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sponsor-'))
    try {
      const w = new FakeWallet()
      const path = join(dir, 'ledger')
      const open = () => new Sponsor(w.asWallet(), Date.now, path)
      const k = holderKey()
      const d = sod()
      const first = open()
      w.createAction.mockImplementationOnce(async args => draftPayment(args))
        .mockResolvedValueOnce({ sendWithResults: [{ txid: 'cd'.repeat(32), status: 'unproven' }] })
      expect(await first.pay(k, d)).toBeNull()
      expect(first.isPending(k, d)).toBe(true)
      expect(readFileSync(path, 'utf8')).toContain('derivationSuffix')
      expect(await open().pay(k, d)).not.toBeNull()
      expect(spends(w)).toHaveLength(1)
      const { txid } = draftPayment(w.createAction.mock.calls[0]![0])
      expect(w.createAction.mock.calls.slice(1).map(([a]) => a.options?.sendWith)).toEqual([[txid], [txid]])
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('replays the recorded draft when the wallet acknowledged submission but the ledger was locked', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sponsor-'))
    try {
      const w = new FakeWallet()
      const path = join(dir, 'ledger')
      const open = () => new Sponsor(w.asWallet(), Date.now, path)
      const k = holderKey()
      const d = sod()
      const first = open()
      w.createAction.mockImplementationOnce(async args => draftPayment(args))
        .mockImplementationOnce(async args => {
          appendFileSync(path + '.lock', '')
          const txid = args.options!.sendWith![0]!
          return { sendWithResults: [{ txid, status: 'unproven' }] }
        })
      expect(await first.pay(k, d)).toBeNull()
      expect(first.isPending(k, d)).toBe(true)
      rmSync(path + '.lock')
      const receipt = await open().pay(k, d)
      expect(receipt).not.toBeNull()
      expect(await open().pay(k, d)).toEqual(receipt)
      expect(spends(w)).toHaveLength(1)
      const ids = w.createAction.mock.calls.slice(1).map(([a]) => a.options?.sendWith)
      expect(ids).toHaveLength(2)
      expect(ids[1]).toEqual(ids[0])
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('reads an earlier ledger receipt without submitting it again', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sponsor-'))
    try {
      const w = new FakeWallet()
      const path = join(dir, 'ledger')
      const k = holderKey()
      const d = sod()
      const receipt = await new Sponsor(w.asWallet(), Date.now, path).pay(k, d)
      const [reservation, draft] = readFileSync(path, 'utf8').trim().split('\n')
      const { pair, payment } = JSON.parse(draft!)
      const old = join(dir, 'previous')
      appendFileSync(old, reservation + '\n' + JSON.stringify({ pair, payment }) + '\n')
      w.createAction.mockClear()
      expect(await new Sponsor(w.asWallet(), Date.now, old).pay(k, d)).toEqual(receipt)
      expect(w.createAction).not.toHaveBeenCalled()
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('preserves the UTC cap on restart while allowing receipt retrieval', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sponsor-'))
    try {
      const w = new FakeWallet()
      const open = (day = 1) => new Sponsor(w.asWallet(), () => day * 86_400_000, join(dir, 'ledger'))
      const s = open()
      const k = holderKey()
      const d = sod()
      const payment = await s.pay(k, d)
      for (let i = 1; i < DAILY_CAP_SATS / SPONSOR_SATS; i++) await s.pay(holderKey(), sod())
      expect(await open().pay(holderKey(), sod())).toBeNull()
      expect(await open().pay(k, d)).toEqual(payment)
      expect(await open(2).pay(holderKey(), sod())).not.toBeNull()
      expect(spends(w)).toHaveLength(DAILY_CAP_SATS / SPONSOR_SATS + 1)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('replays only the verified pair across concurrent retries and restarts', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sponsor-'))
    try {
      const path = join(dir, 'ledger')
      const w = new FakeWallet()
      const open = () => new Sponsor(w.asWallet(), Date.now, path)
      const s = open()
      const k = holderKey()
      const d = sod()
      const [first, second] = await Promise.all([s.pay(k, d), s.pay(k, d)])
      expect(first).not.toBeNull()
      expect(second).toEqual(first)
      expect(await open().pay(k, d)).toEqual(first)
      expect(await open().pay(holderKey(), d)).toBeNull()
      expect(await open().pay(k, sod())).toBeNull()
      expect(readFileSync(path, 'utf8')).not.toContain(d)
      expect(spends(w)).toHaveLength(1)
      const other = holderKey()
      const digest = sod()
      w.createAction.mockRejectedValueOnce(new Error('lost response'))
      expect(await open().pay(other, digest)).toBeNull()
      expect(await open().pay(other, digest)).toBeNull()
      expect(spends(w)).toHaveLength(2)
      appendFileSync(path, '{')
      expect(open).toThrow('Incomplete')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
