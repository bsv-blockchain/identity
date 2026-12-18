import { describe, expect, it } from 'vitest';
import { documentCells, documentChecks, faceChecks, levelSummary, type ChipFindings } from './detail';

const CERTIFIED = {
  givenNames: 'SANNE MARIJKE',
  surname: 'DE VRIES',
  birthDate: '1991-04-17',
  nationality: 'NLD',
  issuingState: 'NLD',
  documentExpiry: '2031-02-06',
  tier: '1',
  chipFreshness: 'none',
  paResult: 'passive-authentication-passed',
  holderDid: 'did:bsv:abc',
};
const SELF = { ...CERTIFIED, paResult: 'self-signed' };
const TODAY = new Date(2026, 11, 10);

const statuses = (rows: { label: string; status: string }[]) => rows.map((r) => [r.label, r.status]);

describe('documentChecks', () => {
  it('lists every optical row the prototype has; only expiry is checked', () => {
    expect(statuses(documentChecks(CERTIFIED, TODAY).optical)).toEqual([
      ['Document type', 'notChecked'],
      ['Text fields', 'notChecked'],
      ['Image quality', 'notChecked'],
      ['Authenticity', 'notChecked'],
      ['Visible digital seal', 'notChecked'],
      ['Not expired', 'pass'],
    ]);
  });

  it('chip rows for a certified passport: access and passive authentication pass, nothing claims a genuine chip', () => {
    const chip = documentChecks(CERTIFIED, TODAY).chip;
    expect(chip.map((c) => [c.code, c.status])).toEqual([
      ['BAC', 'pass'],
      ['PACE', 'notChecked'],
      ['CA', 'notChecked'],
      ['TA', 'notChecked'],
      ['AA', 'notChecked'],
      ['PA', 'pass'],
    ]);
    expect(chip.find((c) => c.code === 'PA')!.detail).toMatch(/verification service/);
  });

  it('self-signed: passive authentication was not done by anyone else', () => {
    const pa = documentChecks(SELF, TODAY).chip.find((c) => c.code === 'PA')!;
    expect(pa.status).toBe('notChecked');
    expect(pa.detail).toMatch(/No verification service/);
  });

  it("without the chip's results: says they aren't kept for this certificate, not that nothing ran", () => {
    const { optical, chip } = documentChecks(SELF, TODAY);
    for (const code of ['PACE', 'CA', 'AA']) expect(chip.find((c) => c.code === code)!.detail).toMatch(/newest certificate/);
    expect(optical.find((c) => c.label === 'Text fields')!.detail).toMatch(/newest certificate/);
  });

  it('every row explains itself', () => {
    const { optical, chip } = documentChecks(CERTIFIED, TODAY);
    for (const c of [...optical, ...chip]) expect(c.detail.length).toBeGreaterThan(20);
  });

  describe('with the chip evidence kept at issuance', () => {
    const CHIP: ChipFindings = {
      accessControl: 'PACE',
      chipAuthentication: 'passed',
      passive: { signature: true, dataGroups: true, issuer: true },
      active: 'verified',
      aa: { challenge: '0011223344556677', signature: 'c2ln', binding: { scheme: 'assert-aa-v1', identityKey: '02' + 'ab'.repeat(32), timestamp: '2026-12-18T10:15:00.000Z' } },
    };
    const row = (code: string, chip: ChipFindings, fields = SELF) => documentChecks(fields, TODAY, chip).chip.find((c) => c.code === code)!;

    it('shows what the chip did on this read', () => {
      expect(documentChecks(SELF, TODAY, CHIP).chip.map((c) => [c.code, c.status])).toEqual([
        ['BAC', 'notChecked'],
        ['PACE', 'pass'],
        ['CA', 'pass'],
        ['TA', 'notChecked'],
        ['AA', 'pass'],
        ['PA', 'pass'],
      ]);
    });

    it('BAC passes when it opened the chip, and PACE then says it was not used', () => {
      const bac = { ...CHIP, accessControl: 'BAC' as const };
      expect(row('BAC', bac).status).toBe('pass');
      expect(row('PACE', bac).status).toBe('notChecked');
      expect(row('BAC', CHIP).detail).toMatch(/PACE/);
    });

    it('a chip with no access control is not a pass for either', () => {
      const open = { ...CHIP, accessControl: 'none' as const };
      expect([row('BAC', open).status, row('PACE', open).status]).toEqual(['notChecked', 'notChecked']);
      expect(row('BAC', open).detail).toMatch(/without/);
    });

    it.each<[ChipFindings['chipAuthentication'], string]>([
      ['passed', 'pass'],
      ['failed', 'fail'],
      ['notSupported', 'notChecked'],
      ['notRun', 'notChecked'],
    ])('chip authentication %s -> %s', (ca, status) => {
      expect(row('CA', { ...CHIP, chipAuthentication: ca }).status).toBe(status);
    });

    it.each<[ChipFindings['active'], string, RegExp]>([
      ['verified', 'pass', /can be checked again/],
      ['not-verified', 'fail', /copied chip/],
      ['unverifiable', 'notChecked', /doesn't say/],
      ['not-signed', 'notChecked', /no signature/],
      ['no-key', 'notChecked', /no key/],
    ])('active authentication %s -> %s', (active, status, says) => {
      const aa = row('AA', { ...CHIP, active });
      expect(aa.status).toBe(status);
      expect(aa.detail).toMatch(says);
    });

    it("a verified signature over a random challenge proves the chip to this phone only, not that it signed for the wallet", () => {
      const aa = row('AA', { ...CHIP, aa: { ...CHIP.aa!, binding: null } });
      expect(aa.status).toBe('pass');
      expect(aa.detail).not.toMatch(/wallet/);
      expect(aa.detail).toMatch(/this phone only/);
    });

    it('self-signed: passive authentication passes on this phone once the issuing country is confirmed', () => {
      const pa = row('PA', CHIP);
      expect(pa.status).toBe('pass');
      expect(pa.detail).toMatch(/on this phone/);
    });

    it("self-signed: an unconfirmed issuing country is not a pass, since anyone can sign their own data", () => {
      const pa = row('PA', { ...CHIP, passive: { signature: true, dataGroups: true, issuer: false } });
      expect(pa.status).toBe('notChecked');
      expect(pa.detail).toMatch(/country/);
    });

    it('self-signed: a signature or data group that did not match fails', () => {
      expect(row('PA', { ...CHIP, passive: { signature: false, dataGroups: true, issuer: true } }).status).toBe('fail');
      expect(row('PA', { ...CHIP, passive: { signature: true, dataGroups: false, issuer: true } }).status).toBe('fail');
    });

    it('certified: passive authentication stays the verification service\'s result', () => {
      const pa = row('PA', { ...CHIP, passive: { signature: true, dataGroups: true, issuer: false } }, CERTIFIED);
      expect(pa.status).toBe('pass');
      expect(pa.detail).toMatch(/verification service/);
    });

    describe('text fields: the code lines on the page against the chip', () => {
      const text = (chip: ChipFindings) => documentChecks(SELF, TODAY, chip).optical.find((c) => c.label === 'Text fields')!;

      it('pass when every field the camera read matches the chip', () => {
        const row = text({ ...CHIP, codeLines: { compared: ['surname', 'givenNames', 'nationality', 'sex'], mismatched: [] } });
        expect(row.status).toBe('pass');
        expect(row.detail).toMatch(/match the chip/);
      });

      it('fail, naming the fields, when the page and the chip disagree', () => {
        const row = text({ ...CHIP, codeLines: { compared: ['surname', 'sex'], mismatched: ['surname', 'sex'] } });
        expect(row.status).toBe('fail');
        expect(row.detail).toMatch(/surname and sex/);
        expect(row.detail).toMatch(/misread/);
      });

      it("scanned, but nothing could be compared field by field: not a pass, and not 'typed'", () => {
        const row = text({ ...CHIP, codeLines: { compared: [], mismatched: [] } });
        expect(row.status).toBe('notChecked');
        expect(row.detail).not.toMatch(/typed/);
      });

      it('typed-in details: only the number and dates, by opening the chip', () => {
        const row = text(CHIP);
        expect(row.status).toBe('notChecked');
        expect(row.detail).toMatch(/typed/);
      });
    });

    it('every row still explains itself', () => {
      for (const c of documentChecks(SELF, TODAY, CHIP).chip) expect(c.detail.length).toBeGreaterThan(20);
    });
  });

  it('expiry: valid through its last day, failed the day after, unknown without a date', () => {
    const expiry = (fields: Record<string, string>, today: Date) =>
      documentChecks(fields, today).optical.find((c) => c.label === 'Not expired')!;
    expect(expiry({ ...CERTIFIED, documentExpiry: '2026-12-10' }, TODAY).status).toBe('pass');
    const lapsed = expiry({ ...CERTIFIED, documentExpiry: '2026-12-09' }, TODAY);
    expect(lapsed.status).toBe('fail');
    expect(lapsed.detail).toContain('9 Dec 2026');
    expect(expiry({ ...CERTIFIED, documentExpiry: '' }, TODAY).status).toBe('notChecked');
  });
});

describe('levelSummary', () => {
  it('a certified passport is level 3, with its evidence and how long it holds', () => {
    expect(levelSummary(CERTIFIED)).toEqual({
      title: 'Level 3, chip verified',
      level: 3,
      meaning: expect.stringContaining('The country that issued your passport signed the data on its chip'),
      evidence: 'Evidence: Netherlands passport.',
      goodUntil: 'Good until 6 Feb 2031, when the document expires.',
    });
  });

  it('self-signed has no level', () => {
    const s = levelSummary(SELF);
    expect(s.title).toBe('Self-signed');
    expect(s.level).toBeNull();
    expect(s.meaning).toMatch(/signed this certificate yourself/);
  });

  it('no expiry, no "good until"', () => {
    expect(levelSummary({ ...CERTIFIED, documentExpiry: '' }).goodUntil).toBeNull();
  });
});

describe('documentCells', () => {
  it('shows what the certificate holds, never the DID or internal fields', () => {
    expect(documentCells(CERTIFIED)).toEqual([
      { label: 'Type', value: 'Passport' },
      { label: 'Issuing state', value: 'Netherlands', flag: '🇳🇱' },
      { label: 'Surname', value: 'DE VRIES' },
      { label: 'Given names', value: 'SANNE MARIJKE' },
      { label: 'Date of birth', value: '17 Apr 1991' },
      { label: 'Date of expiry', value: '6 Feb 2031' },
      { label: 'Nationality', value: 'Netherlands', flag: '🇳🇱' },
    ]);
  });

  it('leaves out what is missing', () => {
    expect(documentCells({ surname: 'X' })).toEqual([
      { label: 'Type', value: 'Passport' },
      { label: 'Surname', value: 'X' },
    ]);
  });
});

describe('faceChecks (opt-in, self-checked on this phone)', () => {
  const rec = { serial: 's', liveness: 'passed' as const, match: 'match' as const, score: 0.61, source: 'flow' as const, checkedAt: '2026-12-10' };

  it('lists both rows, not checked, when no face check was run', () => {
    expect(faceChecks(null).map((c) => [c.label, c.status])).toEqual([
      ['Liveness check', 'notChecked'],
      ['Face matching', 'notChecked'],
    ]);
  });

  it('a match passes both rows and says it was checked on this phone, with the score and date', () => {
    const [live, match] = faceChecks(rec);
    expect([live!.status, match!.status]).toEqual(['pass', 'pass']);
    expect(match!.detail).toMatch(/on this phone/);
    expect(match!.detail).toContain('0.61');
    expect(match!.detail).toContain('10 Dec 2026');
  });

  it('no match fails the row; an inconclusive score is a dash that says so', () => {
    expect(faceChecks({ ...rec, match: 'no-match', score: 0.2 })[1]!.status).toBe('fail');
    const unsure = faceChecks({ ...rec, match: 'inconclusive', score: 0.38 })[1]!;
    expect(unsure.status).toBe('notChecked');
    expect(unsure.detail).toMatch(/inconclusive/i);
  });

  it('says which photo it was compared with', () => {
    expect(faceChecks(rec)[1]!.detail).toMatch(/chip/);
    expect(faceChecks({ ...rec, source: 'document' })[1]!.detail).toMatch(/kept on this phone/);
  });
});
