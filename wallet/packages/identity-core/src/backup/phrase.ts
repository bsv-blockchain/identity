import { Mnemonic, Utils } from '@bsv/sdk'

/** Messages never include the phrase or any word of it. */
export class InvalidPhrase extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidPhrase'
  }
}

const WORDS = 24

/**
 * The 32-byte root key is the BIP-39 entropy itself (English wordlist, 24
 * words). This is an encoding of the key, not a seed derivation.
 */
export function rootKeyToPhrase(rootKeyHex: string): string {
  if (!/^[0-9a-fA-F]{64}$/.test(rootKeyHex)) throw new Error('root key must be 32 bytes of hex')
  return Mnemonic.fromEntropy(Utils.toArray(rootKeyHex, 'hex')).toString()
}

/** Inverse of {@link rootKeyToPhrase}. Throws {@link InvalidPhrase} on a bad word, count or checksum. */
export function phraseToRootKey(phrase: string): string {
  const words = phrase.trim().toLowerCase().split(/\s+/)
  if (words.length !== WORDS) throw new InvalidPhrase(`expected ${WORDS} words, got ${words.length}`)
  let entropy: number[]
  try {
    entropy = new Mnemonic(words.join(' ')).toEntropy()
  } catch {
    // The SDK's message can quote the offending word; do not pass it on.
    throw new InvalidPhrase('phrase has an unknown word or a bad checksum')
  }
  return Utils.toHex(entropy)
}

/**
 * Three distinct word positions (0..23, ascending) for the backup check.
 * Partial Fisher-Yates, so it terminates whatever `rand` returns.
 */
export function pickConfirmationIndices(rand: () => number): [number, number, number] {
  const pool = Array.from({ length: WORDS }, (_, i) => i)
  for (let i = 0; i < 3; i++) {
    const j = i + Math.min(WORDS - 1 - i, Math.floor(rand() * (WORDS - i)))
    const tmp = pool[i] as number
    pool[i] = pool[j] as number
    pool[j] = tmp
  }
  const [a, b, c] = pool.slice(0, 3).sort((x, y) => x - y) as [number, number, number]
  return [a, b, c]
}
