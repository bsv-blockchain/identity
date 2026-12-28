import { describe, expect, it } from 'vitest';
import { DEGRADED_COPY, unlockMessage, normalizePhrase, phraseErrorCopy, compareWallet } from './restore';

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

describe('phraseErrorCopy', () => {
  it('names the word count when it is not 24', () => {
    expect(phraseErrorCopy('abandon ability able')).toBe('Your recovery phrase has 24 words. You entered 3.');
    expect(phraseErrorCopy('')).toBe('Your recovery phrase has 24 words. You entered 0.');
  });

  it('with 24 words, says one is misspelled or out of order', () => {
    expect(phraseErrorCopy(Array(24).fill('abandon').join(' '))).toBe('Check the words: one is misspelled or out of order.');
  });
});

describe('compareWallet', () => {
  it('uses the entire identity and distinguishes a blank phone from a damaged record', () => {
    expect(compareWallet('abc123xyz', 'abc456xyz')).toBe('different');
    expect(compareWallet('abc123xyz', 'abc123xyz')).toBe('match');
    expect(compareWallet('abc123xyz', null)).toBe('unverified');
    expect(compareWallet('abc123xyz', 'unknown')).toBe('unknown');
  });
});

describe('unlockMessage', () => {
  it.each(['CheckUnavailable', 'UnlockCancelled', 'NoUserCheck', 'NoScreenLock', 'WalletKeyUnreadable', 'RecoveryPending', 'Other'])(
    'keeps native details private for %s', name => {
      const copy = unlockMessage(Object.assign(new Error('private data'), { name }));
      expect(copy).not.toMatch(/private data|delete|erase/i);
    }
  );
});
