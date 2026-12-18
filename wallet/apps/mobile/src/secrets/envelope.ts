// Ported from bsv-blockchain/bsv-wallet, packages/expo-wallet-toolbox/core/services/secrets
// (commit ae9dec61), Apache-2.0. Changes: info string `assert-secret-envelope-v1`, this app's
// secret names, and the KEK id check (their assertKekId) folded into openSecret.

/**
 * Secret envelope crypto: pure functions, no I/O, no logging.
 *
 *   seal : DEK = HKDF-SHA256(KEK, salt, "assert-secret-envelope-v1|<name>")
 *          C   = AES-256-GCM(DEK, utf8(plaintext))
 *   open : same derivation, then AES-GCM-decrypt.
 *
 * The KEK never encrypts anything directly: each secret gets its own derived DEK, so a blob
 * sealed as `rootKey` cannot be opened as `didState`.
 *
 * SECURITY: never log inputs or outputs of these functions.
 */
import { Random, SymmetricKey, Utils } from '@bsv/sdk';
import { hkdfSha256 } from './hkdf';

export const ENVELOPE_INFO = 'assert-secret-envelope-v1';

export type SecretName = 'rootKey' | 'didState' | 'pendingSponsor' | 'portrait' | 'faceCheck' | 'chipEvidence';

/** A sealed secret. Inert on its own: opening it needs the KEK. All binary as hex. */
export type EnvelopeBlob = {
  v: 1;
  /** hex(8B): which KEK sealed this, so a stale blob fails loudly. */
  kekId: string;
  /** hex(32B): per-blob HKDF salt. */
  salt: string;
  /** SymmetricKey wire format iv(32) || ct || tag(16), hex. */
  c: string;
};

export class EnvelopeError extends Error {
  constructor(
    readonly code: 'corrupt' | 'bad-version' | 'kek-mismatch',
    message: string
  ) {
    super(message);
    this.name = 'EnvelopeError';
  }
}

const SALT_LEN = 32;
const KEK_LEN = 32;
const MIN_CIPHERTEXT_BYTES = 48;

const deriveDek = (kek: number[], salt: number[], name: SecretName): number[] => hkdfSha256(kek, salt, `${ENVELOPE_INFO}|${name}`, 32);

/** Fresh 32-byte key-encryption key from the platform CSPRNG (@bsv/sdk Random). */
export function generateKek(): number[] {
  return Random(KEK_LEN);
}

/** Short public identifier for a KEK. */
export function generateKekId(): string {
  return Utils.toHex(Random(8));
}

export function sealSecret(kek: number[], kekId: string, name: SecretName, plaintext: string): EnvelopeBlob {
  const salt = Random(SALT_LEN);
  const c = new SymmetricKey(deriveDek(kek, salt, name)).encrypt(Utils.toArray(plaintext, 'utf8')) as number[];
  return { v: 1, kekId, salt: Utils.toHex(salt), c: Utils.toHex(c) };
}

/** Opens a blob sealed by the KEK `kekId`. Throws EnvelopeError only, never a bare crypto Error. */
export function openSecret(kek: number[], kekId: string, name: SecretName, blob: unknown): string {
  const b = blob as EnvelopeBlob | null;
  if (b === null || typeof b !== 'object') throw new EnvelopeError('corrupt', 'envelope: not an object');
  if (b.v !== 1) throw new EnvelopeError('bad-version', `envelope: unsupported version ${String(b.v)}`);
  if (typeof b.salt !== 'string' || typeof b.c !== 'string' || typeof b.kekId !== 'string') {
    throw new EnvelopeError('corrupt', 'envelope: malformed fields');
  }
  if (b.kekId !== kekId) throw new EnvelopeError('kek-mismatch', 'envelope: sealed by a different KEK');

  let salt: number[];
  let ct: number[];
  try {
    salt = Utils.toArray(b.salt, 'hex') as number[];
    ct = Utils.toArray(b.c, 'hex') as number[];
  } catch {
    throw new EnvelopeError('corrupt', 'envelope: bad hex');
  }
  if (salt.length !== SALT_LEN || ct.length < MIN_CIPHERTEXT_BYTES) throw new EnvelopeError('corrupt', 'envelope: bad lengths');

  let plain: number[];
  try {
    plain = new SymmetricKey(deriveDek(kek, salt, name)).decrypt(ct) as number[];
  } catch {
    // Indistinguishable by design: wrong KEK, wrong name, or tampered bytes.
    throw new EnvelopeError('corrupt', 'envelope: decryption failed');
  }
  return Utils.toUTF8(plain);
}
