import { describe, expect, it, vi } from 'vitest';
import { keepPortrait, parsePhotoChoice } from './photoChoice';

vi.mock('expo-secure-store', () => ({}));
vi.mock('./portrait', () => ({}));

describe('parsePhotoChoice', () => {
  it('reads keep and skip; anything else means not asked yet', () => {
    expect(parsePhotoChoice('keep')).toBe('keep');
    expect(parsePhotoChoice('skip')).toBe('skip');
    expect(parsePhotoChoice(null)).toBeNull();
    expect(parsePhotoChoice('yes')).toBeNull();
  });
});

describe('keepPortrait', () => {
  function deps(choice: 'keep' | 'skip' | null) {
    const calls: unknown[][] = [];
    return {
      calls,
      d: { choice: async () => choice, save: async (s: string, j: string | undefined) => void calls.push(['save', s, j]), remove: async () => void calls.push(['remove']) },
    };
  }

  it('keeps the photo only when the holder chose to', async () => {
    const keep = deps('keep');
    await keepPortrait('s1', 'JPEG', keep.d);
    expect(keep.calls).toEqual([['save', 's1', 'JPEG']]);
  });

  it('declined or never asked: no photo is kept, and an older one goes', async () => {
    for (const c of ['skip', null] as const) {
      const x = deps(c);
      await keepPortrait('s1', 'JPEG', x.d);
      expect(x.calls).toEqual([['remove']]);
    }
  });
});
