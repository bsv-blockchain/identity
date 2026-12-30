import { describe, it, expect, vi } from 'vitest'
import type { AcquireCertificateArgs, InternalizeActionArgs, WalletCertificate, WalletInterface } from '@bsv/sdk'
import {
  CertifierUnreachable,
  acceptSponsorPayment,
  acquirePassportCertificate,
  certifierClaims,
  verifyFailureMessage,
  verifyPassport,
  setupStatus,
  type AuthFetchLike,
  type SponsorPayment,
  type VerifyFailureReason
} from '../../src/certify/client'
import { PASSPORT_CERT_TYPE, withDid, type PassportRead } from '../../src/credentials/passportCert'

const MRZ_L1 = 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<'
const MRZ_L2 = 'L898902C36UTO7408122F1204159ZE184226B<<<<<10'
const MRZ = MRZ_L1 + MRZ_L2

const READ: PassportRead = {
  // DG11-upgraded names: mixed case and diacritics the certifier's MRZ comparison would reject.
  firstName: 'Anna María',
  lastName: "Eriksson-O'Neil",
  birthDate: '1974-08-12',
  expiryDate: '2032-04-15',
  nationality: 'UTO',
  mrz: MRZ,
  verification: { securityObject: { sod: 'U09E' } }
}
const URL_ = 'http://certifier.test:8080'
const DID = 'did:bsv:' + 'ab'.repeat(32)
const PAYMENT: SponsorPayment = {
  tx: [1, 2, 3],
  derivationPrefix: 'cHJl',
  derivationSuffix: 'c3Vm',
  senderIdentityKey: '02' + '11'.repeat(32),
  outputIndex: 0
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function fakeFetch(impl: AuthFetchLike['fetch']): AuthFetchLike & { fetch: ReturnType<typeof vi.fn> } {
  return { fetch: vi.fn(impl) }
}

describe('certifierClaims', () => {
  it('takes names from the MRZ, not the reader (DG11) names', () => {
    const c = certifierClaims(READ)
    expect(c.surname).toBe('ERIKSSON')
    expect(c.givenNames).toBe('ANNA MARIA')
    expect(c.issuingState).toBe('UTO')
  })

  it('ignores line breaks in the MRZ (jmrtd returns two lines)', () => {
    const c = certifierClaims({ ...READ, mrz: `${MRZ_L1}\n${MRZ_L2}\n` })
    expect(c).toEqual(certifierClaims(READ))
  })

  it('trims < fillers from nationality and issuing state', () => {
    const l1 = 'P<D<<ERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<'
    const l2 = MRZ_L2.slice(0, 10) + 'D<<' + MRZ_L2.slice(13)
    const c = certifierClaims({ ...READ, nationality: 'D<<', mrz: l1 + l2 })
    expect(c.nationality).toBe('D')
    expect(c.issuingState).toBe('D')
  })

  it('keeps an empty given-names part empty', () => {
    const l1 = 'P<UTOERIKSSON<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<'
    const c = certifierClaims({ ...READ, mrz: l1 + MRZ_L2 })
    expect(c.surname).toBe('ERIKSSON')
    expect(c.givenNames).toBe('')
  })
})

describe('setupStatus', () => {
  const requestId = 'c3b7324a-0f47-4fd8-af10-ada849bbfcf2'
  it('only posts the ticket and refuses automatic charges', async () => {
    const pending = { ok: true, payment: null, paymentPending: true, requestId }
    const af = fakeFetch(async () => jsonResponse(200, pending))
    await expect(setupStatus(af, URL_ + '/', requestId)).resolves.toEqual(pending)
    expect(af.fetch).toHaveBeenCalledWith(URL_ + '/setupStatus', expect.objectContaining({
      method: 'POST', allowPayments: false, body: JSON.stringify({ requestId })
    }))
  })

  it('requires a new verification on expiry and never falls back to uploading a passport', async () => {
    const af = fakeFetch(async () => jsonResponse(409, { ok: false }))
    await expect(setupStatus(af, URL_, requestId)).resolves.toEqual({ ok: false, reason: 'setup-expired' })
    expect(af.fetch).toHaveBeenCalledOnce()
  })

  it('keeps malformed tickets out of automatic retries', async () => {
    const af = fakeFetch(async () => jsonResponse(200, { ok: true, paymentPending: true, requestId: 'invalid' }))
    await expect(verifyPassport(af, URL_, READ)).resolves.toEqual({ ok: true, paymentPending: true, payment: null })
  })
})

describe('verifyPassport', () => {
  it('surfaces network error as CertifierUnreachable', async () => {
    const af = fakeFetch(async () => { throw new TypeError('Network request failed') })
    await expect(verifyPassport(af, URL_, READ)).rejects.toBeInstanceOf(CertifierUnreachable)
  })

  it('returns reason on 422', async () => {
    const af = fakeFetch(async () => jsonResponse(422, { ok: false, reason: 'algorithm-unsupported' }))
    await expect(verifyPassport(af, URL_, READ)).resolves.toEqual({ ok: false, reason: 'algorithm-unsupported' })
  })

  it('posts sod, MRZ and MRZ-form claims as JSON to <url>/verify and returns the payment', async () => {
    const af = fakeFetch(async () => jsonResponse(200, { ok: true, payment: PAYMENT }))
    const r = await verifyPassport(af, `${URL_}/`, { ...READ, mrz: `${MRZ_L1}\n${MRZ_L2}` })
    expect(r).toEqual({ ok: true, payment: PAYMENT })
    expect(af.fetch).toHaveBeenCalledTimes(1)
    const [url, init] = af.fetch.mock.calls[0]!
    expect(url).toBe(`${URL_}/verify`)
    expect(init.allowPayments).toBe(false)
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ 'content-type': 'application/json' })
    expect(JSON.parse(init.body)).toEqual({ sodB64: 'U09E', mrz: MRZ, claims: certifierClaims(READ) })
  })

  it('preserves pending sponsorship separately from successful verification', async () => {
    const result = { ok: true, payment: null, paymentPending: true }
    const af = fakeFetch(async () => jsonResponse(200, result))
    await expect(verifyPassport(af, URL_, READ)).resolves.toEqual(result)
  })

  it('returns a null payment as null', async () => {
    const af = fakeFetch(async () => jsonResponse(200, { ok: true, payment: null }))
    await expect(verifyPassport(af, URL_, READ)).resolves.toEqual({ ok: true, payment: null })
  })

  it('maps other HTTP failures to server-error', async () => {
    for (const status of [400, 401, 500, 502]) {
      const af = fakeFetch(async () => jsonResponse(status, { error: 'x' }))
      await expect(verifyPassport(af, URL_, READ)).resolves.toEqual({ ok: false, reason: 'server-error' })
    }
  })

  it('treats a 422 without a string reason as server-error', async () => {
    const af = fakeFetch(async () => new Response('nope', { status: 422 }))
    await expect(verifyPassport(af, URL_, READ)).resolves.toEqual({ ok: false, reason: 'server-error' })
  })

  it('reports sod-unparseable without calling the certifier when the read has no SOD', async () => {
    const af = fakeFetch(async () => jsonResponse(200, { ok: true, payment: null }))
    const r = await verifyPassport(af, URL_, { ...READ, verification: {} })
    expect(r).toEqual({ ok: false, reason: 'sod-unparseable' })
    expect(af.fetch).not.toHaveBeenCalled()
  })
})

describe('acceptSponsorPayment', () => {
  it('internalizes the payment as a BRC-29 wallet payment', async () => {
    const internalizeAction = vi.fn(async (_a: InternalizeActionArgs) => ({ accepted: true as const }))
    await acceptSponsorPayment({ internalizeAction } as unknown as WalletInterface, PAYMENT)
    expect(internalizeAction).toHaveBeenCalledWith({
      tx: PAYMENT.tx,
      outputs: [{
        outputIndex: 0,
        protocol: 'wallet payment',
        paymentRemittance: {
          derivationPrefix: PAYMENT.derivationPrefix,
          derivationSuffix: PAYMENT.derivationSuffix,
          senderIdentityKey: PAYMENT.senderIdentityKey
        }
      }],
      description: 'DID sponsorship'
    })
  })
})

describe('acquirePassportCertificate', () => {
  it('passes PASSPORT_CERT_TYPE and claims unchanged', async () => {
    const cert = { serialNumber: 'c2VyaWFs' } as WalletCertificate
    const acquireCertificate = vi.fn(async (_a: AcquireCertificateArgs) => cert)
    const claims = withDid(certifierClaims(READ), DID)
    const certifierKey = '03' + '22'.repeat(32)
    const r = await acquirePassportCertificate(
      { acquireCertificate } as unknown as WalletInterface, URL_, certifierKey, claims
    )
    expect(r).toBe(cert)
    expect(acquireCertificate).toHaveBeenCalledWith({
      type: PASSPORT_CERT_TYPE,
      certifier: certifierKey,
      acquisitionProtocol: 'issuance',
      certifierUrl: URL_,
      fields: claims
    })
    expect(acquireCertificate.mock.calls[0]![0].fields).toStrictEqual({ ...claims })
  })
})

describe('verifyFailureMessage', () => {
  const REASONS: VerifyFailureReason[] = [
    'sod-unparseable', 'signature-invalid', 'algorithm-unsupported', 'issuer-not-established',
    'dg1-mismatch', 'document-expired', 'claims-mismatch', 'server-error', 'unreachable'
  ]

  it('says an unsupported algorithm is an issuer we cannot check yet, not a forgery', () => {
    const m = verifyFailureMessage('algorithm-unsupported')
    expect(m.title).toBe("We can't check passports from this issuer yet")
    expect(m.retry).toBe('none')
  })

  it('gives an expired document its own message', () => {
    const m = verifyFailureMessage('document-expired')
    expect(m.title).toMatch(/expired/i)
    expect(m.retry).toBe('none')
  })

  it('maps every reason to a distinct plain message without jargon or accusations', () => {
    const titles = REASONS.map(r => verifyFailureMessage(r).title)
    expect(new Set(titles).size).toBe(REASONS.length)
    for (const t of titles) expect(t).not.toMatch(/forg|fake|fraud|SOD|DG1|MRZ|PA\b|-/i)
  })

  it('offers a verify retry for service problems and a chip re-read for read problems', () => {
    expect(verifyFailureMessage('unreachable').retry).toBe('verify')
    expect(verifyFailureMessage('server-error').retry).toBe('verify')
    expect(verifyFailureMessage('dg1-mismatch').retry).toBe('chip')
  })

  it('falls back to a generic message for an unknown reason', () => {
    const m = verifyFailureMessage('something-new')
    expect(m.title.length).toBeGreaterThan(0)
    expect(m.retry).toBe('none')
  })
})
