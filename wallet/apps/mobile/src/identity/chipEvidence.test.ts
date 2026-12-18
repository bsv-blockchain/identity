import type { PassportResult } from 'expo-nfc-passport-reader';
import { AA_CHALLENGE_SCHEME, aaChallenge, type AaBinding } from 'identity-core';
import { describe, expect, it, vi } from 'vitest';
import type { SealedFileDeps } from './sealedRecord';
import { chipEvidenceRecord, deleteChipEvidence, loadChipEvidence, saveChipEvidence, type ChipEvidenceRecord } from './chipEvidence';

vi.mock('expo-file-system', () => ({}));
vi.mock('../platform/keyVault', () => ({}));

const BINDING: AaBinding = { scheme: AA_CHALLENGE_SCHEME, identityKey: '02' + 'ab'.repeat(32), timestamp: '2026-12-18T10:15:00.000Z' };
const NOW = new Date('2026-12-18T10:16:00.000Z');

function read(over: Partial<PassportResult> = {}): PassportResult {
  return {
    birthDate: '1974-08-12',
    documentNo: 'L898902C3',
    expiryDate: '2032-04-15',
    firstName: 'ANNA MARIA',
    lastName: 'ERIKSSON',
    gender: 'F',
    nationality: 'UTO',
    mrz: 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<L898902C36UTO7408122F3204159ZE184226B<<<<<10',
    identityNo: 'ZE184226B',
    placeOfBirth: 'ZENITH',
    originalFacePhoto: 'JPEG',
    verification: {
      passportCorrectlySigned: true,
      documentSigningCertificateVerified: true,
      passportDataNotTampered: true,
      errors: [],
      securityObject: { sod: 'U09E', hashAlgorithm: 'SHA-256', dataGroupHashes: [] },
    },
    accessControl: 'PACE',
    chipAuthentication: 'passed',
    dataGroups: { DG11: 'REcxMQ==', DG14: 'REcxNA==', DG15: 'REcxNQ==' },
    activeAuthentication: { challenge: aaChallenge(BINDING), signature: 'c2ln', verified: true },
    ...over,
  };
}

describe('chipEvidenceRecord', () => {
  it("keeps the evidence and the phone's results, and nothing else from the read", () => {
    const rec = chipEvidenceRecord('s1', read(), BINDING, NOW)!;
    expect(rec).toEqual({
      v: 1,
      serial: 's1',
      readAt: '2026-12-18',
      accessControl: 'PACE',
      chipAuthentication: 'passed',
      passive: { signature: true, dataGroups: true, issuer: true },
      active: 'verified',
      mrz: read().mrz,
      sod: 'U09E',
      dg14: 'REcxNA==',
      dg15: 'REcxNQ==',
      aa: { challenge: aaChallenge(BINDING), signature: 'c2ln', binding: BINDING },
    });
  });

  it('never keeps DG11, the photo or the parsed details: the code lines carry what is needed', () => {
    const text = JSON.stringify(chipEvidenceRecord('s1', read(), BINDING, NOW));
    for (const leaked of ['REcxMQ==', 'JPEG', 'ZENITH', 'ANNA MARIA']) {
      // The MRZ holds the names in code-line form, never as parsed text.
      expect(text).not.toContain(leaked);
    }
  });

  it('keeps the binding only when it is what the chip signed', () => {
    const random = read({ activeAuthentication: { challenge: '0011223344556677', signature: 'c2ln', verified: true } });
    expect(chipEvidenceRecord('s1', random, BINDING, NOW)!.aa!.binding).toBeNull();
    expect(chipEvidenceRecord('s1', read(), null, NOW)!.aa!.binding).toBeNull();
  });

  it.each<[string, Partial<PassportResult>, ChipEvidenceRecord['active']]>([
    ['verified', {}, 'verified'],
    ['signed but not verified', { activeAuthentication: { challenge: aaChallenge(BINDING), signature: 'c2ln', verified: false } }, 'not-verified'],
    ['has an AA key but did not sign', { activeAuthentication: undefined }, 'not-signed'],
    ['has no AA key', { activeAuthentication: undefined, dataGroups: { DG14: 'REcxNA==' } }, 'no-key'],
  ])('a chip that %s', (_, over, active) => {
    const rec = chipEvidenceRecord('s1', read(over), BINDING, NOW)!;
    expect(rec.active).toBe(active);
    if (active === 'not-signed' || active === 'no-key') expect(rec.aa).toBeUndefined();
  });

  it('keeps how the scanned code lines compared with the chip, when they were scanned', () => {
    const codeLines = { compared: ['surname' as const, 'sex' as const], mismatched: ['sex' as const] };
    expect(chipEvidenceRecord('s1', read(), BINDING, NOW, codeLines)!.codeLines).toEqual(codeLines);
    expect(chipEvidenceRecord('s1', read(), BINDING, NOW, null)!).not.toHaveProperty('codeLines');
  });

  describe("a signature this phone couldn't check is not a failed one", () => {
    const b64 = (bytes: number[]) => Buffer.from(bytes).toString('base64');
    // DER OIDs: id-ecPublicKey 1.2.840.10045.2.1, rsaEncryption 1.2.840.113549.1.1.1, id-AA 2.23.136.1.1.5.
    const EC_KEY = b64([0x6f, 0x10, 0x30, 0x0e, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x05, 0x00]);
    const RSA_KEY = b64([0x6f, 0x0f, 0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01]);
    const DG14_WITH_AA_INFO = b64([0x6e, 0x0a, 0x31, 0x08, 0x30, 0x06, 0x06, 0x06, 0x67, 0x81, 0x08, 0x01, 0x01, 0x05]);
    const DG14_WITHOUT = b64([0x6e, 0x04, 0x31, 0x02, 0x30, 0x00]);
    const unverified = (dg15: string, dg14?: string) =>
      chipEvidenceRecord(
        's1',
        read({
          dataGroups: { DG15: dg15, ...(dg14 !== undefined ? { DG14: dg14 } : {}) },
          activeAuthentication: { challenge: aaChallenge(BINDING), signature: 'c2ln', verified: false },
        }),
        BINDING,
        NOW
      )!.active;

    it('an EC key whose hash DG14 does not name is unverifiable, as the reader never guesses one', () => {
      expect(unverified(EC_KEY, DG14_WITHOUT)).toBe('unverifiable');
      expect(unverified(EC_KEY)).toBe('unverifiable');
    });

    it('an EC key with the hash named, or an RSA key, that did not verify, did not verify', () => {
      expect(unverified(EC_KEY, DG14_WITH_AA_INFO)).toBe('not-verified');
      expect(unverified(RSA_KEY, DG14_WITHOUT)).toBe('not-verified');
    });
  });

  it('keeps nothing without the signed data: there is no evidence to keep', () => {
    const noSod = read({ verification: { ...read().verification, securityObject: undefined } });
    expect(chipEvidenceRecord('s1', noSod, BINDING, NOW)).toBeNull();
  });
});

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

describe('chip evidence store', () => {
  const REC = chipEvidenceRecord('s1', read(), BINDING, NOW)!;

  it('is kept sealed for its certificate and read back for that certificate only', async () => {
    const { d, box } = deps();
    await saveChipEvidence(REC, d);
    expect(box.file!.startsWith('sealed:')).toBe(true);
    expect(await loadChipEvidence('s1', d)).toEqual(REC);
    expect(await loadChipEvidence('s2', d)).toBeNull();
  });

  it('reads back a chip without AA, CA or optional groups', async () => {
    const { d } = deps();
    const bare = chipEvidenceRecord('s1', read({ activeAuthentication: undefined, dataGroups: {}, chipAuthentication: 'notSupported', accessControl: 'BAC' }), null, NOW)!;
    await saveChipEvidence(bare, d);
    expect(await loadChipEvidence('s1', d)).toEqual(bare);
  });

  it('reads back the code line comparison', async () => {
    const { d } = deps();
    const withLines = chipEvidenceRecord('s1', read(), BINDING, NOW, { compared: ['surname'], mismatched: [] })!;
    await saveChipEvidence(withLines, d);
    expect(await loadChipEvidence('s1', d)).toEqual(withLines);
  });

  it('a record that is not chip evidence reads as none and is removed', async () => {
    const { d, box } = deps();
    box.file = `sealed:${JSON.stringify({ ...REC, codeLines: { compared: ['shoeSize'], mismatched: [] } })}`;
    expect(await loadChipEvidence('s1', d)).toBeNull();
    box.file = `sealed:${JSON.stringify({ ...REC, active: 'probably' })}`;
    expect(await loadChipEvidence('s1', d)).toBeNull();
    expect(box.file).toBeNull();
    box.file = `sealed:${JSON.stringify({ ...REC, sod: 42 })}`;
    expect(await loadChipEvidence('s1', d)).toBeNull();
  });

  it('delete removes it', async () => {
    const { d } = deps();
    await saveChipEvidence(REC, d);
    await deleteChipEvidence(d);
    expect(d.exists()).toBe(false);
  });
});
