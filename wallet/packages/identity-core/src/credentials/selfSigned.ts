import { MasterCertificate, PublicKey, Utils } from '@bsv/sdk'
import type { ProtoWallet, WalletInterface } from '@bsv/sdk'
import { certifierClaims } from '../certify/client'
import { DID_PROTOCOL_ID, DID_SUBJECT_KEY_ID } from '../did/constants'
import { PASSPORT_CERT_TYPE } from './passportCert'
import type { PassportRead, VerifiedClaims } from './passportCert'

/*
 * Self-signed mode (testing and dev phase): the holder's own wallet signs the passport
 * certificate, and the DID is a did:key for the DID subject key, never put on chain. No
 * verification service sees the passport and no sats are spent. The certificate says so in its
 * fields (tier 0, paResult self-signed), and its certifier is the holder's own identity key.
 */

/** No revocation token backs a self-signed certificate. */
export const NO_REVOCATION_OUTPOINT = '00'.repeat(32) + '.0'

const SECP256K1_PUB_MULTICODEC = [0xe7, 0x01]
const DID_KEY_RE = /^did:key:zQ3s[1-9A-HJ-NP-Za-km-z]+$/

/** did:key for a compressed secp256k1 key: multicodec 0xe7, base58btc ('z'). */
export function didKeyFromPublicKey(pub: PublicKey): string {
  return 'did:key:z' + Utils.toBase58([...SECP256K1_PUB_MULTICODEC, ...pub.encode(true) as number[]])
}

export function isLocalDid(did: string): boolean {
  return DID_KEY_RE.test(did)
}

/** The wallet's local DID: the same subject key a did:bsv would use, as a did:key. */
export async function localDid(wallet: Pick<WalletInterface, 'getPublicKey'>): Promise<string> {
  const { publicKey } = await wallet.getPublicKey({ protocolID: DID_PROTOCOL_ID, keyID: DID_SUBJECT_KEY_ID, counterparty: 'self' })
  return didKeyFromPublicKey(PublicKey.fromString(publicKey))
}

export type SelfSignedClaims = Omit<VerifiedClaims, 'tier' | 'paResult'> & {
  tier: '0'
  paResult: 'self-signed'
  holderDid: string
}

/** The certifier's claims shape (MRZ names), marked as self-signed. */
export function selfSignedClaims(read: PassportRead, did: string): SelfSignedClaims {
  if (!isLocalDid(did)) throw new Error('a self-signed certificate takes a local did:key')
  return { ...certifierClaims(read), tier: '0', paResult: 'self-signed', holderDid: did }
}

/** Signs the certificate with the holder's own key and stores it in the wallet. Returns its serial number. */
export async function issueSelfSignedPassportCertificate(wallet: WalletInterface, claims: SelfSignedClaims): Promise<string> {
  const cert = await MasterCertificate.issueCertificateForSubject(
    wallet as unknown as ProtoWallet,
    'self',
    claims,
    PASSPORT_CERT_TYPE,
    async () => NO_REVOCATION_OUTPOINT
  )
  await wallet.acquireCertificate({
    type: cert.type,
    certifier: cert.certifier,
    acquisitionProtocol: 'direct',
    fields: cert.fields,
    serialNumber: cert.serialNumber,
    revocationOutpoint: cert.revocationOutpoint,
    signature: cert.signature as string,
    keyringRevealer: 'certifier',
    keyringForSubject: cert.masterKeyring
  })
  return cert.serialNumber
}
