import { beforeEach, describe, expect, it, vi } from 'vitest';
import { keepWithCertificate } from './keepWithCertificate';

const h = vi.hoisted(() => ({ calls: [] as unknown[][], choice: 'keep' as string | null }));
vi.mock('expo-secure-store', () => ({ getItemAsync: async () => h.choice }));
vi.mock('../identity/portrait', () => ({
  savePortrait: async (...a: unknown[]) => void h.calls.push(['photo', ...a]),
  deletePortrait: async () => void h.calls.push(['no photo']),
}));
vi.mock('../face/faceCheckStore', () => ({
  saveFaceCheck: async (r: unknown) => void h.calls.push(['face', r]),
  deleteFaceCheck: async () => void h.calls.push(['no face']),
}));

beforeEach(() => {
  h.calls = [];
  h.choice = 'keep';
});

describe('keepWithCertificate', () => {
  it('keeps the photo and the in-flow face check result under the new serial', async () => {
    await keepWithCertificate('s9', { read: { originalFacePhoto: 'JPEG' }, faceCheck: { match: 'match', score: 0.6 } });
    expect(h.calls[0]).toEqual(['photo', 's9', 'JPEG']);
    expect(h.calls[1]).toEqual(['face', expect.objectContaining({ serial: 's9', match: 'match', score: 0.6, source: 'flow', liveness: 'passed' })]);
  });

  it('without a face check on this read, removes an older result', async () => {
    await keepWithCertificate('s9', { read: { originalFacePhoto: 'JPEG' }, faceCheck: null });
    expect(h.calls[1]).toEqual(['no face']);
  });

  it('touches nothing when the flow was cleared before issuance finished (Android back during issuance)', async () => {
    await keepWithCertificate('s9', { read: null, faceCheck: null });
    expect(h.calls).toEqual([]);
  });

  it("keeps no photo when the holder didn't choose to keep it, and removes an older one", async () => {
    h.choice = 'skip';
    await keepWithCertificate('s9', { read: { originalFacePhoto: 'JPEG' }, faceCheck: null });
    expect(h.calls).not.toContainEqual(['photo', 's9', 'JPEG']);
    expect(h.calls[0]).toEqual(['no photo']);
  });
});
