import {
  Certificate, Hash, MasterCertificate, Utils, createNonce, verifyNonce,
  type WalletCertificate, type WalletInterface
} from '@bsv/sdk'
import { PASSPORT_CERT_TYPE, claimsEqual, type PassportClaims } from '../credentials/passportCert'
import type { AuthFetchLike } from './client'

type Store = {
  getKeyValue(key: string): Promise<string | undefined>
  setKeyValue(key: string, value: string): Promise<void>
}

type Issuance = {
  wallet: WalletInterface
  auth: AuthFetchLike
  storage: Store
  url: string
  certifier: string
  claims: PassportClaims
  sod: string
}

type Envelope = {
  clientNonce: string
  type: string
  fields: Record<string, string>
  masterKeyring: Record<string, string>
}

const hash = (value: unknown) => Utils.toHex(Hash.sha256(JSON.stringify(value)))
const fieldsHash = (fields: Record<string, string>) => hash(Object.keys(fields).sort().map(k => [k, fields[k]]))
const running = new WeakMap<WalletInterface, Map<string, Promise<string>>>()

function paused(): never {
  throw Object.assign(new Error('Check the original certificate request with your issuer.'), { name: 'CertificatePending' })
}

/** Only encrypted BRC-53 fields and the nonce survive a retry. The full passport read stays in memory. */
export async function resumePassportCertificate(args: Issuance): Promise<string> {
  const { wallet, certifier, claims, sod } = args
  if (!sod || new URL(args.url).protocol !== 'https:') return paused()
  const { publicKey: subject } = await wallet.getPublicKey({ identityKey: true })
  const key = 'assert.issuance.v1.' + hash([subject, certifier, claims.holderDid, sod.replace(/\s+/g, '')])
  const jobs = running.get(wallet) ?? new Map<string, Promise<string>>()
  running.set(wallet, jobs)
  const prior = jobs.get(key)
  if (prior) return prior
  const job = acquire(args, key, subject).finally(() => jobs.delete(key))
  jobs.set(key, job)
  return job
}

async function acquire(args: Issuance, key: string, subject: string) {
  const { wallet, auth, storage, url, certifier, claims } = args
  async function save(value: object) {
    const raw = JSON.stringify(value)
    await storage.setKeyValue(key, raw)
    if (await storage.getKeyValue(key) !== raw) return paused()
  }

  const raw = await storage.getKeyValue(key)
  let request: Envelope
  if (raw === undefined) {
    const { certificateFields, masterKeyring } = await MasterCertificate.createCertificateFields(wallet, certifier, claims)
    request = { clientNonce: await createNonce(wallet, certifier), type: PASSPORT_CERT_TYPE, fields: certificateFields, masterKeyring }
    await save({ request })
  } else {
    const saved = JSON.parse(raw)
    if (!saved.request && !saved.serial) return paused()
    // Import can succeed before the final receipt is acknowledged.
    let offset = 0
    for (;;) {
      const page = await wallet.listCertificates({ certifiers: [certifier], types: [PASSPORT_CERT_TYPE], offset, limit: 100 })
      const held = page.certificates.find(c => saved.serial
        ? c.serialNumber === saved.serial && fieldsHash(c.fields) === saved.digest
        : fieldsHash(c.fields) === fieldsHash(saved.request.fields))
      if (held) {
        if (!await valid(held, subject, certifier)) return paused()
        if (!saved.serial) await save({ serial: held.serialNumber, digest: fieldsHash(held.fields) })
        return held.serialNumber
      }
      offset += page.certificates.length
      if (offset >= page.totalCertificates) break
      if (!page.certificates.length) return paused()
    }
    if (!saved.request) return paused()
    request = saved.request
  }

  const { clientNonce, fields, masterKeyring } = request
  if (request.type !== PASSPORT_CERT_TYPE || !await verifyNonce(clientNonce, wallet, certifier)) return paused()
  const decrypted = await MasterCertificate.decryptFields(wallet, masterKeyring, fields, certifier)
  if (!claimsEqual(decrypted as PassportClaims, claims)) return paused()
  const response = await auth.fetch(url.replace(/\/+$/, '') + '/signCertificate', {
    allowPayments: false, expectedIdentityKey: certifier, requireMutualAuth: true,
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request)
  })
  if (response.headers.get('x-bsv-auth-identity-key') !== certifier) return paused()
  if (response.status === 409) return paused()
  if (response.status === 422) throw new Error('No certificate received from certifier')
  if (response.status !== 200) throw new Error('Certificate service unavailable')
  const { serverNonce, certificate: c } = await response.json() as { serverNonce: string; certificate: WalletCertificate }
  if (!await verifyNonce(serverNonce, wallet, certifier) || !await valid(c, subject, certifier) ||
      fieldsHash(c.fields) !== fieldsHash(fields)) return paused()
  const proof = await wallet.verifyHmac({
    hmac: Utils.toArray(c.serialNumber, 'base64'), data: Utils.toArray(clientNonce + serverNonce, 'base64'),
    protocolID: [2, 'certificate issuance'], keyID: serverNonce + clientNonce, counterparty: certifier
  })
  if (proof.valid !== true) return paused()
  const installed = await wallet.acquireCertificate({
    acquisitionProtocol: 'direct', type: PASSPORT_CERT_TYPE, certifier, fields, serialNumber: c.serialNumber,
    revocationOutpoint: c.revocationOutpoint, signature: c.signature, keyringRevealer: 'certifier', keyringForSubject: masterKeyring
  })
  if (installed.serialNumber !== c.serialNumber) return paused()
  await save({ serial: c.serialNumber, digest: fieldsHash(fields) })
  return c.serialNumber
}

async function valid(c: WalletCertificate, subject: string, certifier: string) {
  return c?.type === PASSPORT_CERT_TYPE && c.subject === subject && c.certifier === certifier &&
    /^[0-9a-f]{64}\.0$/.test(c.revocationOutpoint) && !!c.signature &&
    await new Certificate(c.type, c.serialNumber, subject, certifier, c.revocationOutpoint, c.fields, c.signature).verify()
}
