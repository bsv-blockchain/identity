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

  it('rejects other keys at the type level', () => {
    // @ts-expect-error surname is not an allowed meta key
    const bad: Parameters<typeof log.info>[1] = { surname: 'x' }
    expect(bad).toBeDefined()
  })
})
