import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  Certificate,
  MasterCertificate,
  PrivateKey,
  ProtoWallet,
  Utils,
  createNonce,
  verifyNonce,
  type WalletInterface
} from '@bsv/sdk'
import { PASSPORT_CERT_TYPE, type VerifiedClaims } from 'identity-core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ClaimsStore } from '../src/claims'
import { handleSignCertificate, type SignDeps } from '../src/routes/signCertificate'
import { FAKE_TXID, FakeWallet } from './fakeWallet'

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
const DID = 'did:bsv:' + 'ab'.repeat(32)

let server: FakeWallet
let serverId: string
let client: ProtoWallet
let subject: string
let deps: SignDeps
let issuedPath: string

beforeEach(async () => {
  server = new FakeWallet()
  serverId = (await server.getPublicKey({ identityKey: true })).publicKey
  const clientKey = PrivateKey.fromRandom()
  client = new ProtoWallet(clientKey)
  subject = clientKey.toPublicKey().toString()
  issuedPath = join(mkdtempSync(join(tmpdir(), 'certifier-')), 'data', 'issued.jsonl')
  deps = { wallet: server.asWallet(), claims: new ClaimsStore(), issuedPath }
})

/** What a BRC-100 wallet's acquireCertificate (issuance) sends. */
async function request(fields: Record<string, string>, overrides: Record<string, unknown> = {}) {
  const clientNonce = await createNonce(client as unknown as WalletInterface, serverId)
  const { certificateFields, masterKeyring } = await MasterCertificate.createCertificateFields(client, serverId, fields)
  return { clientNonce, type: PASSPORT_CERT_TYPE, fields: certificateFields, masterKeyring, ...overrides }
}

describe('POST /signCertificate', () => {
  it('issues a certificate the holder wallet accepts', async () => {
    deps.claims.put(subject, CLAIMS)
    const body = await request({ ...CLAIMS, holderDid: DID })
    const r = await handleSignCertificate(deps, subject, body)
    expect(r.status).toBe(200)
    const res = r.body as { protocol: string; certificate: Certificate; serverNonce: string }
    expect(res.protocol).toBe('issuance')

    // Client-side checks from wallet-toolbox acquireIssuedCertificateProtocol.
    const c = res.certificate
    expect(await verifyNonce(res.serverNonce, client as unknown as WalletInterface, serverId)).toBe(true)
    const { valid } = await client.verifyHmac({
      hmac: Utils.toArray(c.serialNumber, 'base64'),
      data: Utils.toArray(body.clientNonce + res.serverNonce, 'base64'),
      protocolID: [2, 'certificate issuance'],
      keyID: res.serverNonce + body.clientNonce,
      counterparty: serverId
    })
    expect(valid).toBe(true)
    expect(c.type).toBe(PASSPORT_CERT_TYPE)
    expect(c.subject).toBe(subject)
    expect(c.certifier).toBe(serverId)
    expect(c.revocationOutpoint).toBe(`${FAKE_TXID}.0`)
    expect(c.fields).toEqual(body.fields)
    const reparsed = new Certificate(c.type, c.serialNumber, c.subject, c.certifier, c.revocationOutpoint, c.fields, c.signature)
    expect(await reparsed.verify()).toBe(true)

    // revocation output at index 0
    const args = server.createAction.mock.calls[0]![0]
    expect(args.options?.randomizeOutputs).toBe(false)
    expect(args.outputs![0]!.satoshis).toBe(1)
  })

  it('issued.jsonl line has only serialNumber and holderDid', async () => {
    deps.claims.put(subject, CLAIMS)
    const r = await handleSignCertificate(deps, subject, await request({ ...CLAIMS, holderDid: DID }))
    expect(r.status).toBe(200)
    const lines = readFileSync(issuedPath, 'utf8').trim().split('\n')
    expect(lines).toHaveLength(1)
    const rec = JSON.parse(lines[0]!)
    expect(Object.keys(rec).sort()).toEqual(['holderDid', 'serialNumber'])
    expect(rec).toEqual({ serialNumber: (r.body as { certificate: Certificate }).certificate.serialNumber, holderDid: DID })
  })

  it('signCertificate rejects without prior verify', async () => {
    const r = await handleSignCertificate(deps, subject, await request({ ...CLAIMS, holderDid: DID }))
    expect(r).toEqual({ status: 422, body: { error: 'not-verified' } })
    expect(server.createAction).not.toHaveBeenCalled()
    expect(existsSync(issuedPath)).toBe(false)
  })

  it('signCertificate rejects changed surname', async () => {
    deps.claims.put(subject, CLAIMS)
    const r = await handleSignCertificate(deps, subject, await request({ ...CLAIMS, surname: 'Smith', holderDid: DID }))
    expect(r).toEqual({ status: 422, body: { error: 'claims-mismatch' } })
    expect(server.createAction).not.toHaveBeenCalled()
    expect(existsSync(issuedPath)).toBe(false)
  })

  it('consumes the stored claims (one issuance per verify)', async () => {
    deps.claims.put(subject, CLAIMS)
    expect((await handleSignCertificate(deps, subject, await request({ ...CLAIMS, holderDid: DID }))).status).toBe(200)
    expect(await handleSignCertificate(deps, subject, await request({ ...CLAIMS, holderDid: DID }))).toEqual({
      status: 422,
      body: { error: 'not-verified' }
    })
  })

  it('rejects claims verified by a different identity key', async () => {
    deps.claims.put('02' + 'cd'.repeat(32), CLAIMS)
    expect((await handleSignCertificate(deps, subject, await request({ ...CLAIMS, holderDid: DID }))).body).toEqual({
      error: 'not-verified'
    })
  })

  it('rejects an invalid holder DID', async () => {
    deps.claims.put(subject, CLAIMS)
    const r = await handleSignCertificate(deps, subject, await request({ ...CLAIMS, holderDid: 'did:bsv:nope' }))
    expect(r).toEqual({ status: 422, body: { error: 'claims-mismatch' } })
  })

  it('rejects extra or missing fields', async () => {
    deps.claims.put(subject, CLAIMS)
    const extra = await handleSignCertificate(deps, subject, await request({ ...CLAIMS, holderDid: DID, extra: 'x' }))
    expect(extra).toEqual({ status: 422, body: { error: 'claims-mismatch' } })
    deps.claims.put(subject, CLAIMS)
    const { tier: _t, ...missing } = CLAIMS
    const r = await handleSignCertificate(deps, subject, await request({ ...missing, holderDid: DID }))
    expect(r).toEqual({ status: 422, body: { error: 'claims-mismatch' } })
  })

  it('rejects a bad client nonce without consuming claims', async () => {
    deps.claims.put(subject, CLAIMS)
    const other = new ProtoWallet(PrivateKey.fromRandom())
    const foreignNonce = await createNonce(other as unknown as WalletInterface, serverId)
    const r = await handleSignCertificate(deps, subject, await request({ ...CLAIMS, holderDid: DID }, { clientNonce: foreignNonce }))
    expect(r).toEqual({ status: 400, body: { error: 'invalid-nonce' } })
    expect(deps.claims.size).toBe(1)
  })

  it('rejects the wrong certificate type', async () => {
    deps.claims.put(subject, CLAIMS)
    const r = await handleSignCertificate(deps, subject, await request({ ...CLAIMS, holderDid: DID }, { type: 'AAAA' }))
    expect(r).toEqual({ status: 400, body: { error: 'bad-request' } })
  })

  it('requires an authenticated identity key', async () => {
    expect((await handleSignCertificate(deps, undefined, {})).status).toBe(401)
  })

  it('never logs claim values', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    deps.claims.put(subject, CLAIMS)
    await handleSignCertificate(deps, subject, await request({ ...CLAIMS, holderDid: DID }))
    const out = spy.mock.calls.flat().join('\n')
    spy.mockRestore()
    for (const pii of ['Eriksson', 'Anna', '1974']) expect(out).not.toContain(pii)
  })
})
