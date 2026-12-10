import * as Clipboard from 'expo-clipboard';
import { Directory } from 'expo-file-system';
import { isoDate } from '../identity/card';

/**
 * Copying the recovery phrase and saving it to a file, besides writing it down (after
 * bsv-wallet's app/auth/mnemonic.tsx). Both take the phrase off the protected screen, so the
 * screens say what that exposes.
 *
 * Copy: the clipboard is cleared after a minute if it still holds the phrase (only while the app
 * runs; expo-clipboard can't mark the text sensitive, so Android 13+ shows it in its clipboard
 * preview and keyboards with clipboard history may keep it).
 * Save: the user picks a folder; the file is written, then read back, and only a match counts.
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

export type SaveDeps = {
  /** Throws when the picker is closed without a folder. */
  pickFolder(): Promise<{ create(name: string): { write(text: string): void; read(): Promise<string> } }>;
  now(): Date;
};

const nativeSave: SaveDeps = {
  pickFolder: async () => {
    const dir = await Directory.pickDirectoryAsync();
    return {
      create: (name) => {
        const file = dir.createFile(name, 'text/plain');
        return { write: (t) => file.write(t), read: () => file.text() };
      },
    };
  },
  now: () => new Date(),
};

/** The file's name: the date only, never anything from the phrase or the wallet. */
export function phraseFileName(d: Date): string {
  return `assert-recovery-phrase-${isoDate(d)}.txt`;
}

export async function savePhrase(phrase: string, deps: SaveDeps = nativeSave): Promise<'saved' | 'unverified' | 'cancelled'> {
  let folder: Awaited<ReturnType<SaveDeps['pickFolder']>>;
  try {
    folder = await deps.pickFolder();
  } catch {
    return 'cancelled';
  }
  const file = folder.create(phraseFileName(deps.now()));
  file.write(phrase);
  return (await file.read()) === phrase ? 'saved' : 'unverified';
}
