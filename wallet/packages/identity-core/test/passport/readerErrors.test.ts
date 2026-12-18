import { describe, it, expect } from 'vitest'
import { readerErrorMessage } from '../../src/passport/readerErrors'
import type { ReaderErrorCode } from '../../src/passport/readerErrors'

const RETRY: Record<ReaderErrorCode, 'chip' | 'scan' | 'none'> = {
  INVALID_BAC_KEY: 'scan',
  INVALID_MRZ_KEY: 'scan',
  TAG_LOST: 'chip',
  TIMEOUT: 'chip',
  USER_CANCELED: 'chip',
  NFC_DISABLED: 'none',
  NFC_UNSUPPORTED: 'none',
  BUSY: 'chip',
  INVALID_CHALLENGE: 'chip',
  PA_FAILED: 'none',
  READ_FAILED: 'chip'
}

describe('readerErrorMessage', () => {
  it.each(Object.entries(RETRY))('%s -> retry %s', (code, retry) => {
    const m = readerErrorMessage(code as ReaderErrorCode)
    expect(m.retry).toBe(retry)
    expect(m.title.length).toBeGreaterThan(0)
    expect(m.title).not.toMatch(/[A-Z]{2,}_|NFC|BAC|MRZ|PA\b/)
  })

  it('covers exactly the 11 reader codes with distinct titles', () => {
    const titles = Object.keys(RETRY).map(c => readerErrorMessage(c as ReaderErrorCode).title)
    expect(titles).toHaveLength(11)
    expect(new Set(titles).size).toBe(11)
  })

  it('throws on a code outside the union', () => {
    expect(() => readerErrorMessage('NOPE' as ReaderErrorCode)).toThrow()
  })
})
