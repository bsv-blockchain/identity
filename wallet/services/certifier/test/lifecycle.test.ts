import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { certificateStatus, decideStatus, registerIssued, verifierStatus } from '../src/lifecycle'

const registry = () => ({ issuedPath: join(mkdtempSync(join(tmpdir(), 'assert-status-')), 'issued'), chain: 'test' as const, issuer: 'issuer' })
const serial = Buffer.alloc(32, 1).toString('base64')
const next = Buffer.alloc(32, 2).toString('base64')
describe('issuer lifecycle', () => {
  it('binds actions to the authenticated owner, network and issuer, even after re-issuance retries', () => {
    const r = registry()
    registerIssued(r, serial, 'owner')
    expect(certificateStatus(r, serial, 'other', 'pause')).toBe('unknown')
    expect(certificateStatus({ ...r, chain: 'main' }, serial, 'owner', 'pause')).toBe('unknown')
    expect(certificateStatus({ ...r, issuer: 'other' }, serial, 'owner', 'pause')).toBe('unknown')
    expect(verifierStatus(r, serial)).toBe('issued')
    expect(certificateStatus(r, serial, 'owner', 'pause')).toBe('paused')
    expect(() => registerIssued(r, serial, 'owner')).toThrow()
    expect(certificateStatus(r, serial, 'owner', 'replace')).toBe('replacement-requested')
    expect(certificateStatus(r, serial, 'owner', 'pause')).toBe('replacement-requested')
    expect(verifierStatus(r, serial)).toBe('paused')
    expect(() => decideStatus(r, serial, 'replace', serial)).toThrow()
    expect(() => decideStatus(r, serial, 'replace', next)).toThrow()
    registerIssued(r, next, 'new owner')
    decideStatus(r, serial, 'replace', next)
    expect(verifierStatus(r, serial)).toBe('replaced')
    expect(verifierStatus(r, next)).toBe('issued')
    expect(() => decideStatus(r, serial, 'resume')).toThrow()
  })
  it('keeps unknown and damaged records distinct from issued and makes cancellation final', () => {
    const r = registry()
    expect(verifierStatus(r, serial)).toBe('unknown')
    registerIssued(r, serial, 'owner')
    certificateStatus(r, serial, 'owner', 'pause')
    decideStatus(r, serial, 'resume')
    expect(verifierStatus(r, serial)).toBe('issued')
    decideStatus(r, serial, 'revoke')
    expect(certificateStatus(r, serial, 'owner', 'replace')).toBe('revoked')
    expect(() => decideStatus(r, serial, 'resume')).toThrow()
    const dir = r.issuedPath + '.status'
    writeFileSync(join(dir, readdirSync(dir)[0]!), '{')
    expect(() => verifierStatus(r, serial)).toThrow()
    expect(() => registerIssued(r, serial, 'owner')).toThrow()
  })
})
