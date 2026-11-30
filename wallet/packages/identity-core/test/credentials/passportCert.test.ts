import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import {
  PASSPORT_CERT_TYPE, claimsFromRead, claimsEqual, withDid
} from '../../src/credentials/passportCert'
import type { PassportRead } from '../../src/credentials/passportCert'

const READ: PassportRead = {
  firstName: 'ANNA MARIA',
  lastName: 'ERIKSSON',
  birthDate: '1974-08-12',
  expiryDate: '2032-04-15',
  nationality: 'UTO',
  mrz: 'P<D<<ERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<L898902C36UTO7408122F1204159ZE184226B<<<<<10',
  verification: { securityObject: { sod: 'AAAA' } }
}
const DID = 'did:bsv:' + 'ab'.repeat(32)

describe('passportCert', () => {
  it('cert type is base64 sha256 of the type string', () => {
    expect(PASSPORT_CERT_TYPE).toBe(
      createHash('sha256').update('assert/passport-tier1/v0').digest('base64')
    )
  })

  it('claimsFromRead maps fields and sets fixed values', () => {
    expect(claimsFromRead(READ)).toEqual({
      givenNames: 'ANNA MARIA',
      surname: 'ERIKSSON',
      birthDate: '1974-08-12',
      nationality: 'UTO',
      issuingState: 'D',
      documentExpiry: '2032-04-15',
      tier: '1',
      chipFreshness: 'none',
      paResult: 'passive-authentication-passed'
    })
  })

  it('withDid adds holderDid and rejects invalid DIDs', () => {
    const c = withDid(claimsFromRead(READ), DID)
    expect(c.holderDid).toBe(DID)
    expect(() => withDid(claimsFromRead(READ), 'did:bsv:nope')).toThrow()
  })

  it('claimsEqual compares every field', () => {
    const a = withDid(claimsFromRead(READ), DID)
    expect(claimsEqual(a, { ...a })).toBe(true)
    for (const k of Object.keys(a) as (keyof typeof a)[]) {
      expect(claimsEqual(a, { ...a, [k]: a[k] + 'x' } as typeof a)).toBe(false)
    }
  })

  it('claimsEqual rejects extra or missing keys', () => {
    const a = withDid(claimsFromRead(READ), DID)
    expect(claimsEqual(a, { ...a, extra: 'x' } as any)).toBe(false)
    expect(claimsEqual({ ...a, extra: 'x' } as any, a)).toBe(false)
    const { surname: _s, ...missing } = a
    expect(claimsEqual(a, missing as any)).toBe(false)
  })
})
