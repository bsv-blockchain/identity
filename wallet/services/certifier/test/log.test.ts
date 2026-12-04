import { describe, it, expect, vi, afterEach } from 'vitest'
import { log } from '../src/log'

afterEach(() => vi.restoreAllMocks())

function capture(fn: () => void): Record<string, unknown> {
  const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
  fn()
  expect(spy).toHaveBeenCalledTimes(1)
  return JSON.parse(String(spy.mock.calls[0]![0]))
}

describe('log', () => {
  it('emits one JSON line with event, ts and only allowed keys', () => {
    const out = capture(() => log.info('x', { did: 'did:bsv:aa' }))
    expect(Object.keys(out).sort()).toEqual(['did', 'event', 'ts'])
    expect(out.event).toBe('x')
  })

  it('drops disallowed keys at runtime', () => {
    const out = capture(() =>
      log.info('x', { serial: 's', surname: 'ERIKSSON', mrz: 'P<D' } as any)
    )
    expect(Object.keys(out).sort()).toEqual(['event', 'serial', 'ts'])
  })

  it('drops non-string values', () => {
    const out = capture(() =>
      log.info('x', { did: { surname: 'ERIKSSON' }, serial: new Error('ERIKSSON'), identityKey: 'k' } as any)
    )
    expect(Object.keys(out).sort()).toEqual(['event', 'identityKey', 'ts'])
  })

  it('replaces unsafe events and never echoes them', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    log.info('passport ERIKSSON 1974')
    const line = String(spy.mock.calls[0]![0])
    expect(JSON.parse(line).event).toBe('invalid-event')
    expect(line).not.toContain('ERIKSSON')
  })

  it('rejects other keys at the type level', () => {
    // @ts-expect-error surname is not an allowed meta key
    const bad: Parameters<typeof log.info>[1] = { surname: 'x' }
    expect(bad).toBeDefined()
  })
})
