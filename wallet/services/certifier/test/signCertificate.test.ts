import { certificateStatus } from '../src/lifecycle'
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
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
  type WalletCertificate, type WalletInterface
} from '@bsv/sdk'
import { PASSPORT_CERT_TYPE, resumePassportCertificate, type AuthFetchLike, type VerifiedClaims } from 'identity-core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ClaimsStore } from '../src/claims'
import { handleSignCertificate, type SignDeps } from '../src/routes/signCertificate'
import { draftPayment, FakeWallet } from './fakeWallet'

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
    expect(c.revocationOutpoint).toBe(`${draftPayment(server.createAction.mock.calls[0]![0]).txid}.0`)
    expect(c.fields).toEqual(body.fields)
    const reparsed = new Certificate(c.type, c.serialNumber, c.subject, c.certifier, c.revocationOutpoint, c.fields, c.signature)
    expect(await reparsed.verify()).toBe(true)

    // revocation output at index 0
    const args = server.createAction.mock.calls[0]![0]
    expect(args.options?.randomizeOutputs).toBe(false)
    expect(args.outputs![0]!.satoshis).toBe(1)
  })

  it('resumes an encrypted mobile request after a lost response and lost import acknowledgement', async () => {
    const data = new Map<string, string>()
    const storage = {
      getKeyValue: async (key: string) => data.get(key),
      setKeyValue: async (key: string, value: string) => { data.set(key, value) }
    }
    const held: WalletCertificate[] = []
    const acquire = vi.fn(async (value: WalletCertificate) => {
      held.push({ ...value, subject })
      throw new Error('lost local acknowledgement')
    })
    const wallet = Object.assign(client, {
      acquireCertificate: acquire,
      listCertificates: async () => ({ certificates: held, totalCertificates: held.length })
    }) as unknown as WalletInterface
    const requests: string[] = []
    const auth: AuthFetchLike = { fetch: async (_url, config) => {
      const raw = String(config?.body)
      requests.push(raw)
      const result = await handleSignCertificate(deps, subject, JSON.parse(raw))
      expect(result.status).toBe(200)
      if (requests.length === 1) throw new Error('lost response')
      return Response.json(result.body, { headers: { 'x-bsv-auth-identity-key': serverId } })
    } }
    const start = () => resumePassportCertificate({
      wallet, auth, storage, url: 'https://cert.example', certifier: serverId,
      claims: { ...CLAIMS, holderDid: DID }, sod: 'sample-document'
    })
    deps.claims.put(subject, CLAIMS, 'doc1')
    await expect(start()).rejects.toThrow('lost response')
    expect([...data.values()].join('')).not.toMatch(/Eriksson|sample-document/)
    deps.claims.put(subject, CLAIMS, 'doc1')
    await expect(start()).rejects.toThrow('lost local acknowledgement')
    expect(requests[1]).toBe(requests[0])
    expect(await start()).toBe(held[0]!.serialNumber)
    expect(await start()).toBe(held[0]!.serialNumber)
    expect([...data.values()].join('')).not.toContain('masterKeyring')
    expect(acquire).toHaveBeenCalledOnce()
    expect(server.createAction).toHaveBeenCalledTimes(2)
    expect(requests).toHaveLength(2)
    held.length = 0
    await expect(start()).rejects.toMatchObject({ name: 'CertificatePending' })
  })

  it('never restores a paused card or recreates lost status during issuance replay', async () => {
    const params = { ...deps, chain: 'test' as const }
    const body = await request({ ...CLAIMS, holderDid: DID })
    deps.claims.put(subject, CLAIMS)
    const result = await handleSignCertificate(params, subject, body)
    const serial = (result.body as { certificate: Certificate }).certificate.serialNumber
    const registry = { issuedPath, chain: params.chain, issuer: serverId }
    expect(certificateStatus(registry, serial, subject, 'pause')).toBe('paused')
    deps.claims.put(subject, CLAIMS)
    expect((await handleSignCertificate(params, subject, body)).status).toBe(409)
    rmSync(issuedPath + '.status', { recursive: true })
    deps.claims.put(subject, CLAIMS)
    expect((await handleSignCertificate(params, subject, body)).status).toBe(409)
    expect(certificateStatus(registry, serial, subject, 'check')).toBe('unknown')
    expect(server.createAction).toHaveBeenCalledTimes(2)
  })

  it('replays the same signed result after re-verification and distinguishes a renewed document', async () => {
    const body = await request({ ...CLAIMS, holderDid: DID })
    deps.claims.put(subject, CLAIMS, 'doc1')
    const first = await handleSignCertificate(deps, subject, body)
    expect(first.status).toBe(200)
    deps.claims = new ClaimsStore()
    expect((await handleSignCertificate(deps, subject, body)).status).toBe(422)
    deps.claims.put(subject, CLAIMS, 'doc1')
    const second = await handleSignCertificate(deps, subject, body)
    expect(second.body).toMatchObject({ certificate: (first.body as { certificate: Certificate }).certificate })
    deps.claims.put(subject, CLAIMS, 'doc1')
    expect((await handleSignCertificate(deps, subject, await request({ ...CLAIMS, holderDid: DID }))).status).toBe(409)
    expect(server.createAction).toHaveBeenCalledTimes(2)
    expect(readFileSync(issuedPath, 'utf8').trim().split('\n')).toHaveLength(1)
    deps.claims.put(subject, CLAIMS, 'doc2')
    expect((await handleSignCertificate(deps, subject, await request({ ...CLAIMS, holderDid: DID }))).status).toBe(200)
    expect(server.createAction).toHaveBeenCalledTimes(4)
  })

  it('retries only the recorded revocation output after uncertain submission', async () => {
    const body = await request({ ...CLAIMS, holderDid: DID })
    server.createAction.mockImplementationOnce(async args => draftPayment(args)).mockResolvedValueOnce({})
    deps.claims.put(subject, CLAIMS)
    expect((await handleSignCertificate(deps, subject, body)).status).toBe(409)
    deps.claims.put(subject, CLAIMS)
    expect((await handleSignCertificate(deps, subject, body)).status).toBe(200)
    expect(server.createAction.mock.calls[2]![0].options?.sendWith).toEqual(server.createAction.mock.calls[1]![0].options?.sendWith)
    expect(server.createAction).toHaveBeenCalledTimes(3)
  })

  it('cannot prepare two revocation outputs during overlapping verified requests', async () => {
    const body = await request({ ...CLAIMS, holderDid: DID })
    const other = { ...deps, claims: new ClaimsStore() }
    deps.claims.put(subject, CLAIMS)
    other.claims.put(subject, CLAIMS)
    const results = await Promise.all([deps, other].map(d => handleSignCertificate(d, subject, body)))
    expect(results.some(r => r.status === 200)).toBe(true)
    expect(server.createAction.mock.calls.filter(([args]) => args.options?.noSend)).toHaveLength(1)
    expect(readFileSync(issuedPath, 'utf8').trim().split('\n')).toHaveLength(1)
  })

  it('retains a reservation that might have reached the wallet', async () => {
    const body = await request({ ...CLAIMS, holderDid: DID })
    server.createAction.mockRejectedValueOnce(new Error('interrupted'))
    deps.claims.put(subject, CLAIMS)
    expect((await handleSignCertificate(deps, subject, body)).status).toBe(500)
    deps.claims.put(subject, CLAIMS)
    expect((await handleSignCertificate(deps, subject, body)).status).toBe(409)
    expect(server.createAction).toHaveBeenCalledOnce()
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
