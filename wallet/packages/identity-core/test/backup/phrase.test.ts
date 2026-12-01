import { describe, it, expect } from 'vitest'
import {
  InvalidPhrase, phraseToRootKey, pickConfirmationIndices, rootKeyToPhrase
} from '../../src/backup/phrase'

const KEY = '7f3a9c1e5b2d4f6a8c0e1b3d5f7a9c2e4b6d8f0a1c3e5b7d9f2a4c6e8b0d1f3a'
const ZERO = '00'.repeat(32)

describe('backup phrase', () => {
  it('round-trips a fixed root key through 24 words', () => {
    const phrase = rootKeyToPhrase(KEY)
    expect(phrase.split(' ')).toHaveLength(24)
    expect(phraseToRootKey(phrase)).toBe(KEY)
  })

  it('all-zero entropy is the BIP-39 vector: abandon x23 then art', () => {
    const words = rootKeyToPhrase(ZERO).split(' ')
    expect(words.slice(0, 2)).toEqual(['abandon', 'abandon'])
    expect(words.slice(0, 23).every(w => w === 'abandon')).toBe(true)
    expect(words[23]).toBe('art')
    expect(phraseToRootKey(words.join(' '))).toBe(ZERO)
  })

  it('tolerates case and surrounding whitespace on input', () => {
    const phrase = rootKeyToPhrase(KEY)
    expect(phraseToRootKey(`  ${phrase.toUpperCase().split(' ').join('   ')}\n`)).toBe(KEY)
  })

  it('one changed word fails the checksum with InvalidPhrase', () => {
    const words = rootKeyToPhrase(ZERO).split(' ')
    words[23] = 'abandon' // valid word, wrong checksum
    expect(() => phraseToRootKey(words.join(' '))).toThrow(InvalidPhrase)
  })

  it('an unknown word is InvalidPhrase and the message does not echo it', () => {
    const words = rootKeyToPhrase(KEY).split(' ')
    words[5] = 'notaword'
    let err: unknown
    try { phraseToRootKey(words.join(' ')) } catch (e) { err = e }
    expect(err).toBeInstanceOf(InvalidPhrase)
    expect((err as Error).message).not.toContain('notaword')
  })

  it('wrong word count is InvalidPhrase', () => {
    const words = rootKeyToPhrase(KEY).split(' ')
    expect(() => phraseToRootKey(words.slice(0, 12).join(' '))).toThrow(InvalidPhrase)
  })

  it('rootKeyToPhrase rejects anything but 32 bytes of hex', () => {
    expect(() => rootKeyToPhrase('ab'.repeat(16))).toThrow()
    expect(() => rootKeyToPhrase('zz'.repeat(32))).toThrow()
  })
})

describe('pickConfirmationIndices', () => {
  const seq = (xs: number[]) => { let i = 0; return () => xs[i++ % xs.length] as number }

  it('returns 3 distinct indices in 0..23, ascending', () => {
    for (let s = 0; s < 200; s++) {
      let x = s + 1
      const rand = () => { x = (x * 48271) % 2147483647; return x / 2147483647 }
      const idx = pickConfirmationIndices(rand)
      expect(new Set(idx).size).toBe(3)
      for (const i of idx) { expect(i).toBeGreaterThanOrEqual(0); expect(i).toBeLessThanOrEqual(23) }
      expect([...idx].sort((a, b) => a - b)).toEqual(idx)
    }
  })

  it('terminates with distinct indices even for a constant rand', () => {
    expect(new Set(pickConfirmationIndices(() => 0)).size).toBe(3)
    expect(new Set(pickConfirmationIndices(() => 0.999999)).size).toBe(3)
  })

  it('stays in range if rand returns exactly 1', () => {
    for (const i of pickConfirmationIndices(seq([1]))) expect(i).toBeLessThanOrEqual(23)
  })
})
