import { describe, expect, it, vi } from 'vitest';
import { CLEAR_AFTER_MS, copyPhrase, phraseFileName, savePhrase, type ClipboardDeps, type SaveDeps } from './phraseExport';

vi.mock('expo-clipboard', () => ({}));
vi.mock('expo-file-system', () => ({}));

const PHRASE = 'abandon '.repeat(23) + 'art';

function clipboard() {
  const box = { text: '', timers: [] as (() => void)[] };
  const d: ClipboardDeps = {
    set: async (t) => void (box.text = t),
    get: async () => box.text,
    later: (fn, ms) => {
      expect(ms).toBe(CLEAR_AFTER_MS);
      box.timers.push(fn);
    },
  };
  return { d, box, runTimers: async () => Promise.all(box.timers.map((f) => f())) };
}

describe('copyPhrase', () => {
  it('copies the phrase, then clears the clipboard after a minute', async () => {
    const { d, box, runTimers } = clipboard();
    await copyPhrase(PHRASE, d);
    expect(box.text).toBe(PHRASE);
    await runTimers();
    expect(box.text).toBe('');
  });

  it('leaves the clipboard alone if something else was copied since', async () => {
    const { d, box, runTimers } = clipboard();
    await copyPhrase(PHRASE, d);
    box.text = 'a shopping list';
    await runTimers();
    expect(box.text).toBe('a shopping list');
  });
});

describe('savePhrase', () => {
  function folder(opts: { mangle?: boolean; cancel?: boolean } = {}) {
    const files = new Map<string, string>();
    const d: SaveDeps = {
      pickFolder: async () => {
        if (opts.cancel) throw new Error('cancelled');
        return {
          create: (name) => ({
            write: (t) => void files.set(name, opts.mangle ? t.slice(1) : t),
            read: async () => files.get(name) ?? '',
          }),
        };
      },
      now: () => new Date(2026, 11, 10),
    };
    return { d, files };
  }

  it('writes the phrase to a dated text file in the chosen folder and checks it reads back', async () => {
    const { d, files } = folder();
    expect(await savePhrase(PHRASE, d)).toBe('saved');
    expect(files.get('assert-recovery-phrase-2026-12-10.txt')).toBe(PHRASE);
  });

  it('reports a file that did not read back as written', async () => {
    expect(await savePhrase(PHRASE, folder({ mangle: true }).d)).toBe('unverified');
  });

  it('a closed folder picker is not an error', async () => {
    expect(await savePhrase(PHRASE, folder({ cancel: true }).d)).toBe('cancelled');
  });

  it('names the file by date only, never by anything in the phrase', () => {
    expect(phraseFileName(new Date(2026, 0, 5))).toBe('assert-recovery-phrase-2026-01-05.txt');
  });
});
