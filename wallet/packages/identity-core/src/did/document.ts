import { Utils } from '@bsv/sdk'
import type { BigNumber, PublicKey } from '@bsv/sdk'
import { isValidDid } from './scripts'

export interface Jwk {
  kty: 'EC'
  crv: 'secp256k1'
  x: string
  y: string
}

export interface DidDocument {
  '@context': 'https://www.w3.org/ns/did/v1'
  id: string
  verificationMethod: Array<{
    id: string
    type: 'JsonWebKey2020'
    controller: string
    publicKeyJwk: Jwk
  }>
  authentication: string[]
}

function b64url(bytes: number[]): string {
  return Utils.toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function coord(n: BigNumber | null): string {
  if (n === null) throw new Error('Public key is the point at infinity')
  return b64url(n.toArray('be', 32))
}

export function publicKeyToJwk(pub: PublicKey): Jwk {
  return { kty: 'EC', crv: 'secp256k1', x: coord(pub.x), y: coord(pub.y) }
}

/** Self-controlled DID document; contains no personal data. */
export function buildDidDocument(did: string, subjectPub: PublicKey): DidDocument {
  if (!isValidDid(did)) throw new Error(`Invalid DID: ${did}`)
  const keyId = did + '#subject'
  return {
    '@context': 'https://www.w3.org/ns/did/v1',
    id: did,
    verificationMethod: [
      { id: keyId, type: 'JsonWebKey2020', controller: did, publicKeyJwk: publicKeyToJwk(subjectPub) }
    ],
    authentication: [keyId]
  }
}
