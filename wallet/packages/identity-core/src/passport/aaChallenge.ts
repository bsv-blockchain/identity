import { Hash, Utils } from '@bsv/sdk'

/**
 * The Active Authentication challenge the wallet has the passport chip sign
 * during a read (ICAO 9303-11 §6.1: 8 bytes). Derived from what it is bound to,
 * so a verifier given the binding recomputes it and checks the chip's signature:
 *
 *   SHA-256(scheme ‖ 0x00 ‖ identity key ‖ 0x00 ‖ timestamp), first 8 bytes
 *
 * The signature then shows this chip signed for this wallet's identity key. The
 * timestamp is the phone's own claim, not proof of time: someone holding the
 * chip can sign any timestamp. A later scheme can bind a block hash instead;
 * the scheme name keeps the two apart.
 */
export const AA_CHALLENGE_SCHEME = 'assert-aa-v1'

export type AaBinding = {
  scheme: typeof AA_CHALLENGE_SCHEME
  /** The wallet's identity key, compressed, hex. */
  identityKey: string
  /** When the phone asked, ISO-8601 UTC (`Date.toISOString()`). */
  timestamp: string
}

const COMPRESSED_KEY = /^0[23][0-9a-fA-F]{64}$/
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/

/** The 8-byte challenge for `binding`, lower-case hex. Throws on a binding it can't derive from. */
export function aaChallenge(binding: AaBinding): string {
  if (binding.scheme !== AA_CHALLENGE_SCHEME) throw new Error(`unknown AA challenge scheme: ${String(binding.scheme)}`)
  if (!COMPRESSED_KEY.test(binding.identityKey)) throw new Error('the identity key must be a compressed public key, hex')
  if (!ISO_UTC.test(binding.timestamp)) throw new Error('the timestamp must be ISO-8601 UTC')
  const input = [
    ...Utils.toArray(binding.scheme, 'utf8'),
    0,
    ...Utils.toArray(binding.identityKey.toLowerCase(), 'hex'),
    0,
    ...Utils.toArray(binding.timestamp, 'utf8')
  ]
  return Utils.toHex(Hash.sha256(input).slice(0, 8))
}
