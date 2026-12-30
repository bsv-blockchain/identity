import { describe, it, expect, vi, afterEach } from 'vitest'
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

  it('binds setup status to the latest verification without extending its lifetime', () => {
    let now = 0
    const store = new ClaimsStore(() => now)
    const old = store.put('a', CLAIMS, 'one')
    const id = store.put('a', CLAIMS, 'two')
    expect(store.setupDocument('a', old)).toBeUndefined()
    now = CLAIMS_TTL_MS - 1
    expect(store.setupDocument('a', id)).toBe('two')
    now++
    expect(store.setupDocument('a', id)).toBeUndefined()
    const consumed = store.put('a', CLAIMS, 'three')
    store.take('a')
    expect(store.setupDocument('a', consumed)).toBeUndefined()
  })

  it('unknown key returns null', () => {
    expect(new ClaimsStore().take('nope')).toBeNull()
  })

  it('put sweeps expired entries', () => {
    let now = 0
    const s = new ClaimsStore(() => now)
    s.put('A', CLAIMS)
    now = 600_001
    s.put('B', CLAIMS)
    expect(s.size).toBe(1)
    expect(s.take('A')).toBeNull()
  })

  describe('interval purge', () => {
    afterEach(() => vi.useRealTimers())
    it('purges abandoned entries without put/take', () => {
      vi.useFakeTimers()
      let now = 0
      const s = new ClaimsStore(() => now)
      s.start()
      s.put('A', CLAIMS)
      now = 600_001
      vi.advanceTimersByTime(60_000)
      expect(s.size).toBe(0)
      s.stop()
    })
  })
})
