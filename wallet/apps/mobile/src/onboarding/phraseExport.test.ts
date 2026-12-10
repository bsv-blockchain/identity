import { describe, expect, it, vi } from 'vitest';
import { CLEAR_AFTER_MS, copyPhrase, type ClipboardDeps } from './phraseExport';

vi.mock('expo-clipboard', () => ({}));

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
