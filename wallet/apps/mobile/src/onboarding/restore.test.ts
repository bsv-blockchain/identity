import { describe, expect, it } from 'vitest';
import { DEGRADED_COPY, isLostKey, normalizePhrase } from './restore';

describe('normalizePhrase', () => {
  it('drops numbering, newlines, extra spaces and capitals', () => {
    expect(normalizePhrase(' 1. Abandon  2. ability\n3.able ')).toBe('abandon ability able');
    expect(normalizePhrase('1) one\t2) two')).toBe('one two');
  });

  it('leaves a plain phrase as it is', () => {
    expect(normalizePhrase('abandon ability able')).toBe('abandon ability able');
  });
});

describe('DEGRADED_COPY', () => {
  it('says the key relies on the screen lock alone', () => {
    expect(DEGRADED_COPY).toBe("This phone can't lock your wallet key behind its secure hardware, so it relies on your screen lock alone.");
  });
});

describe('isLostKey', () => {
  it("is true only for the vault's WalletKeyUnreadable", () => {
    expect(isLostKey(Object.assign(new Error('x'), { name: 'WalletKeyUnreadable' }))).toBe(true);
    expect(isLostKey(new Error('Unlock was cancelled or did not succeed.'))).toBe(false);
    expect(isLostKey('WalletKeyUnreadable')).toBe(false);
  });
});
