import { describe, it, expect } from 'vitest'
import { PrivateKey } from '@bsv/sdk'
import { buildDidDocument, publicKeyToJwk } from '../../src/did/document'

const DID = 'did:bsv:' + 'ab'.repeat(32)
const PUB = PrivateKey.fromHex('01'.padStart(64, '0')).toPublicKey()

describe('did document', () => {
  it('encodes secp256k1 generator as unpadded base64url JWK', () => {
    const jwk = publicKeyToJwk(PUB)
    expect(jwk).toEqual({
      kty: 'EC',
      crv: 'secp256k1',
      x: 'eb5mfvncu6xVoGKVzocLBwKb_NstzijZWfKBWxb4F5g',
      y: 'SDradyajxGVdpPv8DhEIqP0XtEimhVQZnEfQj_sQ1Lg'
    })
    expect(jwk.x).not.toContain('=')
    expect(jwk.y).not.toContain('=')
  })

  it('builds a self-controlled document with exact keys', () => {
    const doc = buildDidDocument(DID, PUB)
    expect(Object.keys(doc)).toEqual(['@context', 'id', 'verificationMethod', 'authentication'])
    expect(doc['@context']).toBe('https://www.w3.org/ns/did/v1')
    expect(doc.id).toBe(DID)
    expect(doc.verificationMethod).toEqual([
      { id: DID + '#subject', type: 'JsonWebKey2020', controller: DID, publicKeyJwk: publicKeyToJwk(PUB) }
    ])
    expect(doc.authentication).toEqual([DID + '#subject'])
  })

  it('throws on invalid DID', () => {
    expect(() => buildDidDocument('did:bsv:xyz', PUB)).toThrow()
  })
})
