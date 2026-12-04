import { appendFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import {
  Certificate,
  Hash,
  MasterCertificate,
  Script,
  Utils,
  createNonce,
  verifyNonce,
  type WalletInterface
} from '@bsv/sdk'
import type { Request, Response } from 'express'
import { PASSPORT_CERT_TYPE, claimsEqual, isValidDid, type PassportClaims } from 'identity-core'
import type { ClaimsStore } from '../claims'
import { log } from '../log'
import type { HandlerResult } from './verify'

export type SignDeps = {
  wallet: WalletInterface
  claims: ClaimsStore
  /** `data/issued.jsonl`: one `{ serialNumber, holderDid }` per line, nothing else. */
  issuedPath: string
}

type SignBody =
  | { protocol: 'issuance'; certificate: Certificate; serverNonce: string; timestamp: string; version: '1.0' }
  | { error: 'unauthenticated' | 'bad-request' | 'invalid-nonce' | 'not-verified' | 'claims-mismatch' | 'issuance-failed' }

const isStringRecord = (v: unknown): v is Record<string, string> =>
  v !== null &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  Object.keys(v).length <= 32 &&
  Object.values(v).every((x) => typeof x === 'string')

/**
 * BRC-53 issuance (as `BSVACerts/bsva-cert/server/signCertificate.ts`), gated on a prior /verify:
 * the decrypted fields must equal the claims stored for this identity key plus a valid holderDid.
 * Never logs or returns field values.
 */
export async function handleSignCertificate(
  deps: SignDeps,
  identityKey: string | undefined,
  body: unknown
): Promise<HandlerResult<SignBody>> {
  if (!identityKey || identityKey === 'unknown') return { status: 401, body: { error: 'unauthenticated' } }
  if (body === null || typeof body !== 'object') return { status: 400, body: { error: 'bad-request' } }
  const { clientNonce, type, fields, masterKeyring } = body as Record<string, unknown>
  if (
    typeof clientNonce !== 'string' ||
    type !== PASSPORT_CERT_TYPE ||
    !isStringRecord(fields) ||
    !isStringRecord(masterKeyring)
  ) {
    return { status: 400, body: { error: 'bad-request' } }
  }
  const { wallet } = deps
  const subject = identityKey

  // Replay protection: the client nonce must be one the subject made for us.
  let nonceOk = false
  try {
    nonceOk = await verifyNonce(clientNonce, wallet, subject)
  } catch {
    nonceOk = false
  }
  if (!nonceOk) return { status: 400, body: { error: 'invalid-nonce' } }

  const stored = deps.claims.take(subject)
  if (!stored) {
    log.info('sign.fail.not-verified', { identityKey })
    return { status: 422, body: { error: 'not-verified' } }
  }

  let decrypted: Record<string, string>
  try {
    decrypted = await MasterCertificate.decryptFields(wallet, masterKeyring, fields, subject)
  } catch {
    log.info('sign.fail.decrypt', { identityKey })
    return { status: 400, body: { error: 'bad-request' } }
  }
  const holderDid = decrypted.holderDid
  if (
    typeof holderDid !== 'string' ||
    !isValidDid(holderDid) ||
    !claimsEqual(decrypted as PassportClaims, { ...stored, holderDid })
  ) {
    log.info('sign.fail.claims-mismatch', { identityKey })
    return { status: 422, body: { error: 'claims-mismatch' } }
  }

  try {
    const { publicKey: certifier } = await wallet.getPublicKey({ identityKey: true })
    const serverNonce = await createNonce(wallet, subject)
    const { hmac } = await wallet.createHmac({
      data: Utils.toArray(clientNonce + serverNonce, 'base64'),
      protocolID: [2, 'certificate issuance'],
      keyID: serverNonce + clientNonce,
      counterparty: subject
    })
    const serialNumber = Utils.toBase64(hmac)
    const hashOfSerialNumber = Utils.toHex(Hash.sha256(serialNumber))

    // Revocation outpoint: spending it (unlocking script = serialNumber) revokes the certificate.
    const revocation = await wallet.createAction({
      description: 'Certificate revocation',
      outputs: [
        {
          outputDescription: 'Certificate revocation outpoint',
          satoshis: 1,
          lockingScript: Script.fromASM(`OP_SHA256 ${hashOfSerialNumber} OP_EQUAL`).toHex(),
          basket: 'certificate revocation',
          customInstructions: JSON.stringify({ serialNumber })
        }
      ],
      options: { randomizeOutputs: false, acceptDelayedBroadcast: false }
    })
    if (!revocation.txid) throw new Error('no revocation txid')

    const certificate = new Certificate(
      PASSPORT_CERT_TYPE,
      serialNumber,
      subject,
      certifier,
      `${revocation.txid}.0`,
      fields
    )
    await certificate.sign(wallet)

    await mkdir(dirname(deps.issuedPath), { recursive: true })
    await appendFile(deps.issuedPath, JSON.stringify({ serialNumber, holderDid }) + '\n', 'utf8')
    log.info('sign.issued', { identityKey, serial: serialNumber, did: holderDid })

    return {
      status: 200,
      body: { protocol: 'issuance', certificate, serverNonce, timestamp: new Date().toISOString(), version: '1.0' }
    }
  } catch {
    log.info('sign.fail.issuance', { identityKey })
    return { status: 500, body: { error: 'issuance-failed' } }
  }
}

export function signCertificateRoute(deps: SignDeps) {
  return async (req: Request & { auth?: { identityKey: string } }, res: Response): Promise<void> => {
    const r = await handleSignCertificate(deps, req.auth?.identityKey, req.body)
    if (r.status === 200) res.setHeader('X-Certificate-Protocol', 'issuance')
    res.status(r.status).json(r.body)
  }
}
