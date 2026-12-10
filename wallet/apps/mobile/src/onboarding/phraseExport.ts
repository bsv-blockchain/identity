import * as Clipboard from 'expo-clipboard';

/**
 * Copying the recovery phrase, besides writing it down (after bsv-wallet's app/auth/mnemonic.tsx).
 * The clipboard is cleared after a minute if it still holds the phrase (only while the app runs;
 * expo-clipboard can't mark the text sensitive, so Android 13+ shows it in its clipboard preview
 * and keyboards with clipboard history may keep it). The screens say so.
 *
 * No "save to a file": a plain-text file can land in a cloud folder, against the recovery spec's
 * holder-controlled offline backup. An encrypted backup file is separate work.
 *
 * SECURITY: never log the phrase.
 */

export const CLEAR_AFTER_MS = 60_000;

export type ClipboardDeps = {
  set(text: string): Promise<unknown>;
  get(): Promise<string>;
  later(fn: () => Promise<void>, ms: number): void;
};

const nativeClipboard: ClipboardDeps = {
  set: (t) => Clipboard.setStringAsync(t),
  get: () => Clipboard.getStringAsync(),
  later: (fn, ms) => {
    setTimeout(() => void fn().catch(() => undefined), ms);
  },
};

export async function copyPhrase(phrase: string, deps: ClipboardDeps = nativeClipboard): Promise<void> {
  await deps.set(phrase);
  deps.later(async () => {
    // Only clear our own copy: something copied since is the user's.
    if ((await deps.get()) === phrase) await deps.set('');
  }, CLEAR_AFTER_MS);
}
