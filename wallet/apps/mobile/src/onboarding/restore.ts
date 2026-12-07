/**
 * Text helpers for the restore screen (src/app/(onboarding)/restore.tsx). The phrase itself is
 * never logged or shown back: validation errors name no word.
 */

/** The 24 words as typed or pasted: lower case, single spaces, without "1." / "1)" numbering. */
export function normalizePhrase(input: string): string {
  return input
    .toLowerCase()
    .replace(/\d+\s*[.)]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0)
    .join(' ');
}

/** Why a phrase was rejected, from the normalized phrase: the word count, or else a bad word or order. */
export function phraseErrorCopy(normalized: string): string {
  const count = normalized === '' ? 0 : normalized.split(' ').length;
  if (count !== 24) return `Your recovery phrase has 24 words. You entered ${count}.`;
  return 'Check the words: one is misspelled or out of order.';
}

/** The replace confirmation; `unknown` when the phone's wallet can't be told apart from this one. */
export function replaceCopy(unknown: boolean): string {
  return unknown
    ? "This phone has a wallet that may be different. If it is, its certificates stay on this phone but won't show until you restore its phrase again."
    : "This phone has a different wallet. Its certificates stay on this phone but won't show until you restore its phrase again.";
}

/** Shown where the phone can only protect the wallet key with its screen lock (vault policy `degraded`). */
export const DEGRADED_COPY = "This phone can't lock your wallet key behind its secure hardware, so it relies on your screen lock alone.";

/**
 * The wallet key can't be unlocked any more (src/platform/keyVault.ts WalletKeyUnreadable): the
 * screen should send the user to restore (reason=lost), which also offers to delete. By name, so
 * screens need not import the vault.
 */
export function isLostKey(e: unknown): boolean {
  return e instanceof Error && e.name === 'WalletKeyUnreadable';
}
