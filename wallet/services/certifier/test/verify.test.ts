import type { VerifiedClaims } from 'identity-core'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { PrivateKey } from '@bsv/sdk'
import type * as pkijs from 'pkijs'
import { ClaimsStore } from '../src/claims'
import { loadCscas } from '../src/pa/verify'
import { handleSetupStatus, handleVerify, type VerifyDeps } from '../src/routes/verify'
import { Sponsor, type Payment } from '../src/sponsor'
import { FakeWallet } from './fakeWallet'
import { makeSod } from './fixtures/makeSod'

// ICAO 9303 Part 4 specimen (Utopia) — not a real person.
const MRZ = 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<' + 'L898902C36UTO7408122F1204159ZE184226B<<<<<10'
const CLAIMS: VerifiedClaims = {
  givenNames: 'Anna Maria',
  surname: 'Eriksson',
  birthDate: '1974-08-12',
  nationality: 'UTO',
  issuingState: 'UTO',
  documentExpiry: '2012-04-15',
  tier: '1',
  chipFreshness: 'none',
  paResult: 'passive-authentication-passed'
}
const KEY = '02' + 'cd'.repeat(32)
const PAYMENT: Payment = {
  tx: [1, 2, 3],
  derivationPrefix: 'cHJlZml4',
  derivationSuffix: 'c3VmZml4',
  senderIdentityKey: '03' + 'ef'.repeat(32),
  outputIndex: 0
}

// The specimen expires 2012-04-15: run the happy path on a clock before that (R14).
const BEFORE_EXPIRY = Date.UTC(2011, 5, 1)
const AFTER_EXPIRY = Date.UTC(2026, 10, 30)

let sodB64: string
let cscas: pkijs.Certificate[]
beforeAll(async () => {
  const f = await makeSod({ mrz: MRZ })
  sodB64 = f.sodB64
  cscas = loadCscas([f.cscaPem])
})

function deps(now = BEFORE_EXPIRY): VerifyDeps & { pay: ReturnType<typeof vi.fn> } {
  const pay = vi.fn(async (_k: string, _sod: string): Promise<Payment | null> => PAYMENT)
  return { sponsor: { pay }, claims: new ClaimsStore(), cscas, now: () => now, pay }
}

describe('POST /verify', () => {
  it('stores claims and returns the payment on PA ok and matching claims', async () => {
    const d = deps()
    const r = await handleVerify(d, KEY, { sodB64, mrz: MRZ, claims: CLAIMS })
    expect(r).toEqual({ status: 200, body: { ok: true, payment: PAYMENT } })
    const sodDigest = createHash('sha256').update(Buffer.from(sodB64, 'base64')).digest('hex')
    expect(d.pay).toHaveBeenCalledWith(KEY, sodDigest)
    expect(d.claims.take(KEY)).toEqual(CLAIMS)
  })

  it('keeps verified claims when sponsorship awaits reconciliation', async () => {
    const d = deps()
    d.pay.mockResolvedValueOnce(null)
    const sponsor = { pay: d.pay, isPending: () => true }
    const r = await handleVerify({ ...d, sponsor }, KEY, { sodB64, mrz: MRZ, claims: CLAIMS })
    expect(r).toEqual({ status: 200, body: { ok: true, payment: null, paymentPending: true, requestId: expect.any(String) } })
    const body = { requestId: r.body.ok && r.body.requestId }
    expect((await handleSetupStatus(d, undefined, body)).status).toBe(401)
    expect((await handleSetupStatus(d, 'other', body)).status).toBe(409)
    expect((await handleSetupStatus(d, KEY, {})).status).toBe(409)
    expect(d.pay).toHaveBeenCalledTimes(1)
    expect(await handleSetupStatus(d, KEY, body)).toEqual({ status: 200, body: { ok: true, payment: PAYMENT } })
    expect(d.pay.mock.calls[1]).toEqual(d.pay.mock.calls[0])
    expect(d.claims.take(KEY)).toEqual(CLAIMS)
  })

  it('returns payment null when the sponsor declines', async () => {
    const d = deps()
    d.pay.mockResolvedValueOnce(null)
    const r = await handleVerify(d, KEY, { sodB64, mrz: MRZ, claims: CLAIMS })
    expect(r).toEqual({ status: 200, body: { ok: true, payment: null } })
    expect(d.claims.size).toBe(1)
  })

  it('no payment on failed PA', async () => {
    const d = deps()
    const other = MRZ.replace('ERIKSSON', 'ERIKSSEN')
    const r = await handleVerify(d, KEY, { sodB64, mrz: other, claims: { ...CLAIMS, surname: 'Eriksen' } })
    expect(r).toEqual({ status: 422, body: { ok: false, reason: 'dg1-mismatch' } })
    expect(d.pay).not.toHaveBeenCalled()
    expect(d.claims.size).toBe(0)
  })

  it('maps PA reasons 1:1', async () => {
    const d = deps()
    const r = await handleVerify({ ...d, cscas: [] }, KEY, { sodB64, mrz: MRZ, claims: CLAIMS })
    expect(r).toEqual({ status: 422, body: { ok: false, reason: 'issuer-not-established' } })
    const g = await handleVerify(d, KEY, { sodB64: 'AAAA', mrz: MRZ, claims: CLAIMS })
    expect(g).toEqual({ status: 422, body: { ok: false, reason: 'sod-unparseable' } })
    expect(d.pay).not.toHaveBeenCalled()
  })

  it('verify rejects claims not matching MRZ', async () => {
    const d = deps()
    const r = await handleVerify(d, KEY, { sodB64, mrz: MRZ, claims: { ...CLAIMS, birthDate: '1975-08-12' } })
    expect(r).toEqual({ status: 422, body: { ok: false, reason: 'claims-mismatch' } })
    expect(d.pay).not.toHaveBeenCalled()
    expect(d.claims.size).toBe(0)
  })

  it('rejects an expired document with document-expired and no payment', async () => {
    const d = deps(AFTER_EXPIRY)
    const r = await handleVerify(d, KEY, { sodB64, mrz: MRZ, claims: CLAIMS })
    expect(r).toEqual({ status: 422, body: { ok: false, reason: 'document-expired' } })
    expect(d.pay).not.toHaveBeenCalled()
    expect(d.claims.size).toBe(0)
  })

  it('accepts a document on its expiry day (UTC)', async () => {
    const d = deps(Date.UTC(2012, 3, 15, 23, 59))
    expect((await handleVerify(d, KEY, { sodB64, mrz: MRZ, claims: CLAIMS })).status).toBe(200)
  })

  it('reports the PA reason, not document-expired, for an expired forgery', async () => {
    const d = deps(AFTER_EXPIRY)
    const r = await handleVerify({ ...d, cscas: [] }, KEY, { sodB64, mrz: MRZ, claims: CLAIMS })
    expect(r).toEqual({ status: 422, body: { ok: false, reason: 'issuer-not-established' } })
  })

  it('same SOD under a second identity key: verify ok, payment null', async () => {
    const wallet = new FakeWallet()
    const d: VerifyDeps = { sponsor: new Sponsor(wallet.asWallet()), claims: new ClaimsStore(), cscas, now: () => BEFORE_EXPIRY }
    const KEY1 = PrivateKey.fromRandom().toPublicKey().toString()
    const KEY2 = PrivateKey.fromRandom().toPublicKey().toString()
    const first = await handleVerify(d, KEY1, { sodB64, mrz: MRZ, claims: CLAIMS })
    expect(first.body).toMatchObject({ ok: true, payment: { outputIndex: 0 } })
    expect(await handleVerify(d, KEY2, { sodB64, mrz: MRZ, claims: CLAIMS })).toEqual({
      status: 200,
      body: { ok: true, payment: null }
    })
    expect(wallet.createAction.mock.calls.filter(([a]) => !a.options?.sendWith)).toHaveLength(1)
    expect(d.claims.take(KEY2)).toEqual(CLAIMS)
  })

  it('rejects claims with extra or missing keys', async () => {
    const d = deps()
    const extra = await handleVerify(d, KEY, { sodB64, mrz: MRZ, claims: { ...CLAIMS, holderDid: 'x' } })
    expect(extra.status).toBe(400)
    const { tier: _t, ...missing } = CLAIMS
    expect((await handleVerify(d, KEY, { sodB64, mrz: MRZ, claims: missing })).status).toBe(400)
    expect(d.pay).not.toHaveBeenCalled()
  })

  it('rejects malformed bodies with 400 and no PII in the response', async () => {
    const d = deps()
    for (const body of [null, 'x', {}, { sodB64, mrz: 1, claims: CLAIMS }, { sodB64, mrz: MRZ, claims: null }]) {
      expect(await handleVerify(d, KEY, body)).toEqual({ status: 400, body: { ok: false, reason: 'bad-request' } })
    }
  })

  it('requires an authenticated identity key', async () => {
    const d = deps()
    expect(await handleVerify(d, undefined, { sodB64, mrz: MRZ, claims: CLAIMS })).toEqual({
      status: 401,
      body: { ok: false, reason: 'unauthenticated' }
    })
    expect(await handleVerify(d, 'unknown', { sodB64, mrz: MRZ, claims: CLAIMS })).toMatchObject({ status: 401 })
  })

  it('never puts MRZ or name data into logs', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const d = deps()
    await handleVerify(d, KEY, { sodB64, mrz: MRZ, claims: CLAIMS })
    await handleVerify(d, KEY, { sodB64, mrz: MRZ, claims: { ...CLAIMS, surname: 'Other' } })
    const out = spy.mock.calls.flat().join('\n')
    spy.mockRestore()
    for (const pii of ['ERIKSSON', 'Eriksson', 'Anna', '1974', '740812', 'L898902C3', 'Other']) {
      expect(out).not.toContain(pii)
    }
  })
})
