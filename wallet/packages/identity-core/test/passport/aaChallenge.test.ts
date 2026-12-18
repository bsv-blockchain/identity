import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { AA_CHALLENGE_SCHEME, aaChallenge, type AaBinding } from '../../src/passport/aaChallenge'

const KEY = '02' + 'ab'.repeat(32)
const BINDING: AaBinding = { scheme: AA_CHALLENGE_SCHEME, identityKey: KEY, timestamp: '2026-12-18T10:15:00.000Z' }

/** The derivation, written out independently: SHA-256(scheme ‖ 0 ‖ key bytes ‖ 0 ‖ timestamp), first 8 bytes. */
function reference(b: AaBinding): string {
  return createHash('sha256')
    .update(Buffer.from(b.scheme, 'utf8'))
    .update(Buffer.from([0]))
    .update(Buffer.from(b.identityKey, 'hex'))
    .update(Buffer.from([0]))
    .update(Buffer.from(b.timestamp, 'utf8'))
    .digest()
    .subarray(0, 8)
    .toString('hex')
}

describe('aaChallenge', () => {
  it('is the first 8 bytes of SHA-256 over the scheme, the identity key and the timestamp', () => {
    expect(aaChallenge(BINDING)).toBe(reference(BINDING))
    expect(aaChallenge(BINDING)).toMatch(/^[0-9a-f]{16}$/)
  })

  it('changes with the wallet key and with the timestamp', () => {
    const other = aaChallenge({ ...BINDING, identityKey: '03' + 'ab'.repeat(32) })
    const later = aaChallenge({ ...BINDING, timestamp: '2026-12-18T10:15:01.000Z' })
    expect(new Set([aaChallenge(BINDING), other, later]).size).toBe(3)
  })

  it('reads the key case-insensitively, as the same key', () => {
    expect(aaChallenge({ ...BINDING, identityKey: KEY.toUpperCase() })).toBe(aaChallenge(BINDING))
  })

  it.each([
    ['an uncompressed key', { identityKey: '04' + 'ab'.repeat(64) }],
    ['a key that is not hex', { identityKey: '02' + 'zz'.repeat(32) }],
    ['a timestamp that is not ISO-8601 UTC', { timestamp: '18/12/2026 10:15' }],
    ['another scheme', { scheme: 'assert-aa-v2' }]
  ])('refuses %s', (_, change) => {
    expect(() => aaChallenge({ ...BINDING, ...change } as AaBinding)).toThrow()
  })
})
