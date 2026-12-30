import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { certificateStatus, registerIssued } from '../src/lifecycle'
import { lifetime, presentations } from '../src/routes/presentation'

const keys = ['1', '2', '3'].map(n => '02' + n.repeat(64))
const requester = keys[0]!, holder = keys[1]!, other = keys[2]!
const serial = Buffer.alloc(32, 4).toString('base64')
const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'assert-check-'))
  dirs.push(dir)
  const registry = { issuedPath: join(dir, 'issued'), chain: 'test' as const, issuer: 'issuer' }
  registerIssued(registry, serial, holder)
  const submit = presentations(1)
  const create = { action: 'create', network: 'test' }
  const id = submit(registry, requester, create, 0)!.id
  const confirm = { action: 'confirm', network: 'test', id, serial }
  const redeem = { action: 'redeem', network: 'test', id }
  return { registry, submit, id, confirm, redeem, create }
}

describe('one-time issuer checks', () => {
  it('binds both roles, hides identifiers and consumes the result once', () => {
    const { registry: r, submit, id, confirm, redeem } = setup()
    expect(submit(r, requester, redeem, 1)?.state).toBe('waiting')
    expect(submit(r, other, confirm, 1)).toBeUndefined()
    expect(submit(r, requester, confirm, 1)).toBeUndefined()
    expect(submit(r, holder, { ...confirm, network: 'main' }, 1)).toBeUndefined()
    expect(submit(r, holder, confirm, 1)?.state).toBe('approved')
    expect(submit(r, holder, confirm, 1)).toBeUndefined()
    expect(submit(r, other, redeem, 1)).toBeUndefined()
    expect(submit(r, requester, redeem, 1)).toEqual({ id, state: 'confirmed', network: 'test', issuer: 'issuer' })
    expect(submit(r, requester, redeem, 1)).toBeUndefined()
  })
  it('rechecks the issuer record at redemption', () => {
    const { registry: r, submit, confirm, redeem } = setup()
    submit(r, holder, confirm, 1)
    certificateStatus(r, serial, holder, 'pause')
    expect(submit(r, requester, redeem, 1)).toBeUndefined()
  })
  it('bounds pending checks and rejects expired, replaced and cancelled codes', () => {
    const { registry: r, submit, create, redeem, confirm } = setup()
    expect(submit(r, other, create, 1)).toBeUndefined()
    const next = submit(r, requester, create, 1)!
    expect(submit(r, holder, confirm, 2)).toBeUndefined()
    expect(submit(r, holder, { ...confirm, id: next.id }, lifetime + 1)).toBeUndefined()
    const cancel = { ...redeem, id: submit(r, requester, create, lifetime + 2)!.id, action: 'cancel' }
    expect(submit(r, other, cancel, lifetime + 3)).toBeUndefined()
    expect(submit(r, requester, cancel, lifetime + 3)?.state).toBe('cancelled')
    expect(submit(r, holder, { ...confirm, id: cancel.id }, lifetime + 4)).toBeUndefined()
  })
})
