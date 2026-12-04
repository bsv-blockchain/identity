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
