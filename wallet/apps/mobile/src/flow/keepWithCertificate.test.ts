import type { PassportResult } from 'expo-nfc-passport-reader';
import { AA_CHALLENGE_SCHEME, aaChallenge, type AaBinding } from 'identity-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseMrz } from 'expo-nfc-passport-reader/build/mrzParse';
import { scannedCodeLines } from './codeLines';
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
vi.mock('expo-file-system', () => ({}));
vi.mock('../platform/keyVault', () => ({}));
vi.mock('../identity/chipEvidence', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  saveChipEvidence: async (r: unknown) => void h.calls.push(['chip', r]),
  deleteChipEvidence: async () => void h.calls.push(['no chip']),
}));

const BINDING: AaBinding = { scheme: AA_CHALLENGE_SCHEME, identityKey: '02' + 'ab'.repeat(32), timestamp: '2026-12-18T10:15:00.000Z' };

function read(over: Partial<PassportResult> = {}): PassportResult {
  return {
    birthDate: '1974-08-12',
    documentNo: 'L898902C3',
    expiryDate: '2032-04-15',
    firstName: 'ANNA',
    lastName: 'ERIKSSON',
    gender: 'F',
    nationality: 'UTO',
    mrz: 'P<UTOERIKSSON<<ANNA<<<<<<<<<<<<<<<<<<<<<<<<<L898902C36UTO7408122F3204159<<<<<<<<<<<<<<00',
    originalFacePhoto: 'JPEG',
    verification: {
      passportCorrectlySigned: true,
      documentSigningCertificateVerified: true,
      passportDataNotTampered: true,
      errors: [],
      securityObject: { sod: 'U09E', hashAlgorithm: 'SHA-256', dataGroupHashes: [] },
    },
    accessControl: 'BAC',
    chipAuthentication: 'notSupported',
    dataGroups: { DG15: 'REcxNQ==' },
    activeAuthentication: { challenge: aaChallenge(BINDING), signature: 'c2ln', verified: true },
    ...over,
  };
}

beforeEach(() => {
  h.calls = [];
  h.choice = 'keep';
});

describe('keepWithCertificate', () => {
  it('keeps the photo and the in-flow face check result under the new serial', async () => {
    await keepWithCertificate('s9', { read: read(), faceCheck: { match: 'match', score: 0.6 }, aaBinding: BINDING, scanned: null });
    expect(h.calls[0]).toEqual(['photo', 's9', 'JPEG']);
    expect(h.calls[1]).toEqual(['face', expect.objectContaining({ serial: 's9', match: 'match', score: 0.6, source: 'flow', liveness: 'passed' })]);
  });

  it("keeps the chip's evidence under the new serial, with the binding its challenge came from", async () => {
    await keepWithCertificate('s9', { read: read(), faceCheck: null, aaBinding: BINDING, scanned: null });
    expect(h.calls).toContainEqual([
      'chip',
      expect.objectContaining({ serial: 's9', sod: 'U09E', active: 'verified', aa: expect.objectContaining({ binding: BINDING }) }),
    ]);
  });

  it('compares the scanned code lines with the chip and keeps the result; typed-in details keep none', async () => {
    const scanned = scannedCodeLines(parseMrz(read().mrz.replace(/(.{44})/, '$1\n')));
    await keepWithCertificate('s9', { read: read(), faceCheck: null, aaBinding: null, scanned: { ...scanned, surname: 'ERIKSSEN' } });
    expect(h.calls).toContainEqual(['chip', expect.objectContaining({ codeLines: expect.objectContaining({ mismatched: ['surname'] }) })]);
    h.calls = [];
    await keepWithCertificate('s9', { read: read(), faceCheck: null, aaBinding: null, scanned: null });
    expect(h.calls).toContainEqual(['chip', expect.not.objectContaining({ codeLines: expect.anything() })]);
  });

  it("scanned, but the chip's code lines don't parse: records that nothing compared, not that they were typed", async () => {
    const scanned = scannedCodeLines(parseMrz(read().mrz.replace(/(.{44})/, '$1\n')));
    await keepWithCertificate('s9', { read: read({ mrz: 'unreadable' }), faceCheck: null, aaBinding: null, scanned });
    expect(h.calls).toContainEqual(['chip', expect.objectContaining({ codeLines: { compared: [], mismatched: [] } })]);
  });

  it('a read with no signed data removes older evidence rather than leaving it on a new certificate', async () => {
    const noSod = read({ verification: { ...read().verification, securityObject: undefined } });
    await keepWithCertificate('s9', { read: noSod, faceCheck: null, aaBinding: null, scanned: null });
    expect(h.calls).toContainEqual(['no chip']);
  });

  it('without a face check on this read, removes an older result', async () => {
    await keepWithCertificate('s9', { read: read(), faceCheck: null, aaBinding: null, scanned: null });
    expect(h.calls[1]).toEqual(['no face']);
  });

  it('touches nothing when the flow was cleared before issuance finished (Android back during issuance)', async () => {
    await keepWithCertificate('s9', { read: null, faceCheck: null, aaBinding: null, scanned: null });
    expect(h.calls).toEqual([]);
  });

  it("keeps no photo when the holder didn't choose to keep it, and removes an older one", async () => {
    h.choice = 'skip';
    await keepWithCertificate('s9', { read: read(), faceCheck: null, aaBinding: null, scanned: null });
    expect(h.calls).not.toContainEqual(['photo', 's9', 'JPEG']);
    expect(h.calls[0]).toEqual(['no photo']);
  });
});
