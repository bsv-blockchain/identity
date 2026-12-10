import { describe, expect, it, vi } from 'vitest';
import { deletePortrait, hasPortrait, loadPortrait, savePortrait, type PortraitDeps } from './portrait';

vi.mock('expo-file-system', () => ({}));
vi.mock('../platform/keyVault', () => ({}));

/** An in-memory file and a reversible stand-in for sealing; `locked` makes the vault calls throw. */
function deps(opts: { stuck?: boolean } = {}) {
  const box = { file: null as string | null, locked: false };
  const d: PortraitDeps = {
    read: async () => box.file,
    write: (s) => void (box.file = s),
    remove: () => {
      if (!opts.stuck) box.file = null;
    },
    exists: () => box.file !== null,
    seal: (v) => {
      if (box.locked) throw new Error('locked');
      return `sealed:${v}`;
    },
    open: (raw) => {
      if (box.locked) throw new Error('locked');
      return raw.startsWith('sealed:') ? raw.slice('sealed:'.length) : null;
    },
  };
  return { d, box };
}

describe('card photo', () => {
  it('is kept sealed for its certificate and loads for that certificate only', async () => {
    const { d, box } = deps();
    await savePortrait('serial-1', 'JPEG', d);
    expect(box.file).not.toBeNull();
    expect(box.file!.startsWith('sealed:')).toBe(true);
    expect(await loadPortrait('serial-1', d)).toBe('JPEG');
    expect(await loadPortrait('serial-2', d)).toBeNull();
  });

  it('a new certificate replaces the photo; one read without a photo removes the old one', async () => {
    const { d } = deps();
    await savePortrait('serial-1', 'OLD', d);
    await savePortrait('serial-2', 'NEW', d);
    expect(await loadPortrait('serial-1', d)).toBeNull();
    expect(await loadPortrait('serial-2', d)).toBe('NEW');
    await savePortrait('serial-3', undefined, d);
    expect(hasPortrait(d)).toBe(false);
  });

  it("a file that won't open (another wallet's, corrupt) reads as none and is removed", async () => {
    const { d, box } = deps();
    box.file = 'garbage';
    expect(await loadPortrait('serial-1', d)).toBeNull();
    expect(box.file).toBeNull();
    box.file = 'sealed:not json';
    expect(await loadPortrait('serial-1', d)).toBeNull();
    expect(box.file).toBeNull();
  });

  it('none stored reads as none', async () => {
    const { d } = deps();
    expect(await loadPortrait('serial-1', d)).toBeNull();
    expect(hasPortrait(d)).toBe(false);
  });

  it('a locked vault reads as none without deleting the photo', async () => {
    const { d, box } = deps();
    await savePortrait('serial-1', 'JPEG', d);
    box.locked = true;
    expect(await loadPortrait('serial-1', d)).toBeNull();
    expect(box.file).not.toBeNull();
  });

  it('delete removes it, and says so when the file survives', async () => {
    const ok = deps();
    await savePortrait('serial-1', 'JPEG', ok.d);
    await deletePortrait(ok.d);
    expect(hasPortrait(ok.d)).toBe(false);
    const stuck = deps({ stuck: true });
    await savePortrait('serial-1', 'JPEG', stuck.d);
    await expect(deletePortrait(stuck.d)).rejects.toThrow();
  });
});
