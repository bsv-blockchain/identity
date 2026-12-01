import { describe, it, expect } from 'vitest'
import { Certificate, MasterCertificate, PrivateKey, ProtoWallet, Utils } from '@bsv/sdk'
import type { AcquireCertificateArgs, WalletInterface } from '@bsv/sdk'
import { PASSPORT_CERT_TYPE } from '../../src/credentials/passportCert'
import type { PassportRead } from '../../src/credentials/passportCert'
import {
  NO_REVOCATION_OUTPOINT, didKeyFromPublicKey, isLocalDid, issueSelfSignedPassportCertificate, localDid, selfSignedClaims
} from '../../src/credentials/selfSigned'

const READ: PassportRead = {
  firstName: 'Anna María',
  lastName: 'Eriksson',
  birthDate: '1974-08-12',
  expiryDate: '2034-04-15',
  nationality: 'UTO',
  mrz: 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<L898902C36UTO7408122F3404159<<<<<<<<<<<<<<04',
  verification: { securityObject: { sod: 'AAAA' } }
}

describe('didKeyFromPublicKey', () => {
  const pub = PrivateKey.fromRandom().toPublicKey()

  it('is did:key with the secp256k1 multicodec prefix and base58btc', () => {
    const did = didKeyFromPublicKey(pub)
    // Every compressed secp256k1 did:key starts zQ3s (0xe7 0x01 varint + 0x02/0x03).
    expect(did).toMatch(/^did:key:zQ3s[1-9A-HJ-NP-Za-km-z]+$/)
    const bytes = Utils.fromBase58(did.slice('did:key:z'.length))
    expect(bytes.slice(0, 2)).toEqual([0xe7, 0x01])
    expect(Utils.toHex(bytes.slice(2))).toBe(pub.toString())
  })

  it('isLocalDid accepts it and rejects did:bsv', () => {
    expect(isLocalDid(didKeyFromPublicKey(pub))).toBe(true)
    expect(isLocalDid('did:bsv:' + 'ab'.repeat(32))).toBe(false)
  })
})

describe('localDid', () => {
  it('is stable for a wallet and differs between wallets', async () => {
    const a = new ProtoWallet(PrivateKey.fromRandom())
    const b = new ProtoWallet(PrivateKey.fromRandom())
    expect(await localDid(a)).toBe(await localDid(a))
    expect(await localDid(a)).not.toBe(await localDid(b))
  })

  it('is not the identity key: it uses the DID subject key', async () => {
    const key = PrivateKey.fromRandom()
    const w = new ProtoWallet(key)
    expect(await localDid(w)).not.toBe(didKeyFromPublicKey(key.toPublicKey()))
  })
})

describe('selfSignedClaims', () => {
  it('takes the MRZ names and marks the certificate self-signed', () => {
    const did = didKeyFromPublicKey(PrivateKey.fromRandom().toPublicKey())
    const c = selfSignedClaims(READ, did)
    expect(c).toMatchObject({
      givenNames: 'ANNA MARIA',
      surname: 'ERIKSSON',
      issuingState: 'UTO',
      documentExpiry: '2034-04-15',
      tier: '0',
      paResult: 'self-signed',
      holderDid: did
    })
  })

  it('refuses a holder DID that is not a local did:key', () => {
    expect(() => selfSignedClaims(READ, 'did:bsv:' + 'ab'.repeat(32))).toThrow()
  })
})

describe('issueSelfSignedPassportCertificate', () => {
  it('stores a certificate signed by the wallet itself, which verifies and decrypts', async () => {
    const proto = new ProtoWallet(PrivateKey.fromRandom())
    let captured: AcquireCertificateArgs | null = null
    const wallet = Object.assign(proto, {
      acquireCertificate: async (args: AcquireCertificateArgs) => {
        captured = args
        return {}
      }
    }) as unknown as WalletInterface
    const { publicKey: me } = await proto.getPublicKey({ identityKey: true })
    const claims = selfSignedClaims(READ, await localDid(proto))

    const serial = await issueSelfSignedPassportCertificate(wallet, claims)

    const a = captured as unknown as AcquireCertificateArgs
    expect(a.acquisitionProtocol).toBe('direct')
    expect(a.type).toBe(PASSPORT_CERT_TYPE)
    expect(a.certifier).toBe(me)
    expect(a.serialNumber).toBe(serial)
    expect(a.revocationOutpoint).toBe(NO_REVOCATION_OUTPOINT)
    expect(a.keyringRevealer).toBe('certifier')

    const cert = new Certificate(a.type, a.serialNumber!, me, me, a.revocationOutpoint!, a.fields, a.signature)
    expect(await cert.verify()).toBe(true)
    const plain = await MasterCertificate.decryptFields(proto, a.keyringForSubject!, a.fields, 'self')
    expect(plain).toEqual(claims)
  })
})
