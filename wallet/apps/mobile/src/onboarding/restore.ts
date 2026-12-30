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

// Keep native error strings and any underlying storage details off screen.
export function unlockMessage(error: unknown): string {
  switch (error instanceof Error ? error.name : '') {
    case 'UnlockCancelled': return 'Unlock didn’t finish. Try again when you’re ready.';
    case 'CheckUnavailable': return 'Device check unavailable. Wait, then unlock your phone with its passcode and try again.';
    case 'NoScreenLock': return 'Set up a screen lock in your phone settings, then try again.';
    case 'NoUserCheck': return 'This phone can’t run the required device check. Check your unlock settings.';
    case 'WalletKeyUnreadable': return 'This phone can’t read the saved wallet key. Keep the app installed and check your recovery options.';
    case 'FilesUnreadable': return 'We couldn’t verify the saved files. Keep them here, check the backup and try again or use another trusted phone.';
    case 'DatabaseConflict': return 'This phone has two wallet databases. Both have been kept. Don’t erase the app. Use another trusted phone to restore your key.';
    case 'FileMismatch': return 'The saved records belong to another wallet or network. Try another backup. Your files haven’t changed.';
    case 'WalletBusy': return 'A wallet operation is still finishing. Wait a moment and retry.';
    case 'CheckRunning': return 'A previous check is still finishing. Wait a moment, then try again.';
    case 'RecordsMissing': return 'Your wallet key is here but its records are missing. Keep Assert installed. Use recovery help to check your backup and review your options.';
    case 'RecoveryPending': return 'Setup was interrupted. Reopen Assert to check which wallet is ready.';
    default: return 'Couldn’t verify this wallet. Keep the app installed and try again.';
  }
}

export function compareWallet(identity: string, current: string | null) {
  if (current === null) return 'unverified';
  if (current === 'unknown') return 'unknown';
  return identity === current ? 'match' : 'different';
}

/** Shown where the phone can only protect the wallet key with its screen lock (vault policy `degraded`). */
export const DEGRADED_COPY = "This phone can't lock your wallet key behind its secure hardware, so it relies on your screen lock alone.";
