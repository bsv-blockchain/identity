import { describe, expect, it, vi } from 'vitest';
import { keepPortrait, loadCardPhoto, parsePhotoChoice, turnPhotoOff } from './photoChoice';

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

describe('turnPhotoOff', () => {
  it('removes the photo first, and records Off only once it is gone', async () => {
    const calls: string[] = [];
    await turnPhotoOff({ remove: async () => void calls.push('remove'), save: async (c) => void calls.push(`save ${c}`) });
    expect(calls).toEqual(['remove', 'save skip']);
  });

  it('a failed removal leaves the choice as it was, so Off can be tried again', async () => {
    const calls: string[] = [];
    const failing = turnPhotoOff({
      remove: async () => {
        throw new Error("The photo couldn't be removed from this phone. Try again.");
      },
      save: async (c) => void calls.push(`save ${c}`),
    });
    await expect(failing).rejects.toThrow(/couldn't be removed/);
    expect(calls).toEqual([]);
  });
});

describe('loadCardPhoto', () => {
  it('shows a kept photo only while the choice is keep', async () => {
    const load = async () => 'JPEG';
    expect(await loadCardPhoto('s1', { choice: async () => 'keep', load })).toBe('JPEG');
    expect(await loadCardPhoto('s1', { choice: async () => 'skip', load })).toBeNull();
    expect(await loadCardPhoto('s1', { choice: async () => null, load })).toBeNull();
  });
});
