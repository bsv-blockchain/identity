import { describe, it, expect } from 'vitest'
import { ClaimsStore, CLAIMS_TTL_MS } from '../src/claims'
import type { PassportClaims } from 'identity-core'

const CLAIMS: PassportClaims = {
  givenNames: 'A', surname: 'B', birthDate: '1990-01-01', nationality: 'UTO',
  issuingState: 'D', documentExpiry: '2032-01-01', tier: '1', chipFreshness: 'none',
  paResult: 'passive-authentication-passed', holderDid: 'did:bsv:' + 'ab'.repeat(32)
}

describe('ClaimsStore', () => {
  it('ttl is 10 minutes', () => expect(CLAIMS_TTL_MS).toBe(600_000))

  it('take returns claims once, then null', () => {
    const s = new ClaimsStore(() => 0)
    s.put('k', CLAIMS)
    expect(s.take('k')).toEqual(CLAIMS)
    expect(s.take('k')).toBeNull()
  })

  it('take returns null after TTL, not before', () => {
    let now = 0
    const s = new ClaimsStore(() => now)
    s.put('a', CLAIMS)
    s.put('b', CLAIMS)
    now = 599_999
    expect(s.take('a')).toEqual(CLAIMS)
    now = 600_000
    expect(s.take('b')).toBeNull()
  })

  it('unknown key returns null', () => {
    expect(new ClaimsStore().take('nope')).toBeNull()
  })
})
