import { describe, expect, it } from 'vitest';
import { EnvelopeError, generateKek, generateKekId, openSecret, sealSecret, type EnvelopeBlob } from './envelope';

const kek = generateKek();
const kekId = generateKekId();

function code(f: () => unknown): string | undefined {
  try {
    f();
  } catch (e) {
    return e instanceof EnvelopeError ? e.code : 'not-envelope-error';
  }
  return undefined;
}

describe('envelope', () => {
  it('seal then open returns the plaintext', () => {
    const blob = sealSecret(kek, kekId, 'rootKey', 'aa'.repeat(32));
    expect(openSecret(kek, kekId, 'rootKey', blob)).toBe('aa'.repeat(32));
  });

  it('a blob sealed as rootKey does not open as didState', () => {
    const blob = sealSecret(kek, kekId, 'rootKey', 'secret');
    expect(code(() => openSecret(kek, kekId, 'didState', blob))).toBe('corrupt');
  });

  it('a flipped ciphertext byte fails with corrupt', () => {
    const blob = sealSecret(kek, kekId, 'rootKey', 'secret');
    const last = blob.c.slice(-2) === '00' ? '01' : '00';
    expect(code(() => openSecret(kek, kekId, 'rootKey', { ...blob, c: blob.c.slice(0, -2) + last }))).toBe('corrupt');
  });

  it('a different kekId fails with kek-mismatch', () => {
    const blob = sealSecret(kek, kekId, 'rootKey', 'secret');
    expect(code(() => openSecret(kek, generateKekId(), 'rootKey', blob))).toBe('kek-mismatch');
  });

  it('an unknown version fails with bad-version', () => {
    const blob = sealSecret(kek, kekId, 'rootKey', 'secret');
    expect(code(() => openSecret(kek, kekId, 'rootKey', { ...blob, v: 2 } as unknown as EnvelopeBlob))).toBe('bad-version');
  });

  it('two seals of the same plaintext differ', () => {
    const a = sealSecret(kek, kekId, 'rootKey', 'secret');
    const b = sealSecret(kek, kekId, 'rootKey', 'secret');
    expect(a.salt).not.toBe(b.salt);
    expect(a.c).not.toBe(b.c);
  });
});
