import { describe, expect, it } from 'vitest';
import { DEGRADED_COPY, lostKeyReason, normalizePhrase, phraseErrorCopy, replaceCopy } from './restore';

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

describe('lostKeyReason', () => {
  it("is 'lost' for the vault's WalletKeyUnreadable, 'nocheck' for NoUserCheck, else null", () => {
    expect(lostKeyReason(Object.assign(new Error('x'), { name: 'WalletKeyUnreadable' }))).toBe('lost');
    expect(lostKeyReason(Object.assign(new Error('x'), { name: 'NoUserCheck' }))).toBe('nocheck');
    expect(lostKeyReason(new Error('Unlock was cancelled or did not succeed.'))).toBeNull();
    expect(lostKeyReason('WalletKeyUnreadable')).toBeNull();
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

describe('replaceCopy', () => {
  it('says the wallet is different only when it is known to be', () => {
    expect(replaceCopy(false)).toBe("This phone has a different wallet. Its certificates stay on this phone but won't show until you restore its phrase again.");
    expect(replaceCopy(true)).toBe(
      "This phone has a wallet that may be different. If it is, its certificates stay on this phone but won't show until you restore its phrase again."
    );
  });
});
