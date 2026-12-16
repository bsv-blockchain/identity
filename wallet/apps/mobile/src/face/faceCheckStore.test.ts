import { describe, expect, it, vi } from 'vitest';
import type { SealedFileDeps } from '../identity/sealedRecord';
import { deleteFaceCheck, loadFaceCheck, saveFaceCheck, type FaceCheckRecord } from './faceCheckStore';

vi.mock('expo-file-system', () => ({}));
vi.mock('../platform/keyVault', () => ({}));

function deps() {
  const box = { file: null as string | null };
  const d: SealedFileDeps = {
    read: async () => box.file,
    write: (s) => void (box.file = s),
    remove: () => void (box.file = null),
    exists: () => box.file !== null,
    seal: (v) => `sealed:${v}`,
    open: (raw) => (raw.startsWith('sealed:') ? raw.slice(7) : null),
  };
  return { d, box };
}

const REC: FaceCheckRecord = { serial: 's1', liveness: 'passed', match: 'match', score: 0.61, source: 'flow', checkedAt: '2026-12-10' };

describe('face check result', () => {
  it('is kept sealed for its certificate and read back for that certificate only', async () => {
    const { d, box } = deps();
    await saveFaceCheck(REC, d);
    expect(box.file!.startsWith('sealed:')).toBe(true);
    expect(await loadFaceCheck('s1', d)).toEqual(REC);
    expect(await loadFaceCheck('s2', d)).toBeNull();
  });

  it('a record that is not a face check result reads as none and is removed', async () => {
    const { d, box } = deps();
    box.file = `sealed:${JSON.stringify({ ...REC, match: 'probably' })}`;
    expect(await loadFaceCheck('s1', d)).toBeNull();
    expect(box.file).toBeNull();
    box.file = `sealed:${JSON.stringify({ ...REC, score: 'high' })}`;
    expect(await loadFaceCheck('s1', d)).toBeNull();
  });

  it('delete removes it', async () => {
    const { d } = deps();
    await saveFaceCheck(REC, d);
    await deleteFaceCheck(d);
    expect(d.exists()).toBe(false);
  });
});
