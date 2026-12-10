import { describe, expect, it } from 'vitest';
import { documentCells, documentChecks, levelSummary } from './detail';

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

  it('every row explains itself', () => {
    const { optical, chip } = documentChecks(CERTIFIED, TODAY);
    for (const c of [...optical, ...chip]) expect(c.detail.length).toBeGreaterThan(20);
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
      meaning: expect.stringContaining('signed by the country that issued it'),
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
