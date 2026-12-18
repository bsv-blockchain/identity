import { describe, expect, it } from 'vitest';
import { CHIP_LEVEL, SCAN_NOTE, SCAN_NOTE_SELF, SELF_SIGNED, UNPROVED, cardFromFields, expiryLabel, expiryState, formatDocDate, isSelfSigned } from './card';

describe('formatDocDate', () => {
  // The reader (fromMrzDate) and so the certificate's documentExpiry give YYYY-MM-DD.
  it('reads a YYYY-MM-DD date', () => {
    expect(formatDocDate('2034-04-15')).toBe('15 Apr 2034');
    expect(formatDocDate('2029-01-01')).toBe('1 Jan 2029');
  });

  it('returns null for anything that is not a valid YYYY-MM-DD date', () => {
    expect(formatDocDate('')).toBeNull();
    expect(formatDocDate('340415')).toBeNull();
    expect(formatDocDate('2034-13-01')).toBeNull();
    expect(formatDocDate('2034-02-30')).toBeNull();
  });
});

describe('cardFromFields', () => {
  const fields = {
    givenNames: 'ANNA MARIA',
    surname: 'ERIKSSON',
    issuingState: 'UTO',
    documentExpiry: '2034-04-15',
    birthDate: '1974-08-12',
  };

  it('builds the card from decrypted certificate fields', () => {
    expect(cardFromFields(fields)).toEqual({
      name: 'Anna Maria Eriksson',
      initials: 'AE',
      document: 'UTO passport',
      goodUntil: '15 Apr 2034',
      expires: '2034-04-15',
      selfSigned: false,
    });
  });

  it('names the issuing state as the document screens do, keeping an unknown code as it is', () => {
    expect(cardFromFields({ ...fields, issuingState: 'NLD' }).document).toBe('Netherlands passport');
    expect(cardFromFields({ ...fields, issuingState: 'D<<' }).document).toBe('Germany passport');
  });

  it('marks a certificate the wallet signed itself', () => {
    expect(cardFromFields({ ...fields, paResult: 'self-signed' }).selfSigned).toBe(true);
    expect(cardFromFields({ ...fields, paResult: 'passive-authentication-passed' }).selfSigned).toBe(false);
    expect(isSelfSigned({ paResult: 'self-signed' })).toBe(true);
    expect(isSelfSigned({})).toBe(false);
  });

  it('copes with missing fields', () => {
    expect(cardFromFields({ surname: 'TESTER' })).toEqual({
      name: 'Tester',
      initials: 'T',
      document: 'Passport',
      goodUntil: null,
      expires: null,
      selfSigned: false,
    });
    expect(cardFromFields({})).toEqual({ name: 'Passport holder', initials: '?', document: 'Passport', goodUntil: null, expires: null, selfSigned: false });
  });

  it('never carries the birth date onto the card', () => {
    expect(JSON.stringify(cardFromFields(fields))).not.toContain('1974');
  });
});

describe('home copy', () => {
  const allCopy = [SCAN_NOTE, UNPROVED.title, UNPROVED.body, CHIP_LEVEL.name, CHIP_LEVEL.meaning].join('\n');

  // Prototype lines 0.1 cannot say: the verification service sees the passport details,
  // and Passive Authentication alone does not rule out a cloned chip or prove who holds it.
  it.each([/nothing (about it )?is sent/i, /\bgenuine\b/i, /belongs to/i, /\bface\b/i, /@\w+/])('makes no claim matching %s', (re) => {
    expect(allCopy).not.toMatch(re);
  });

  it('says the verification service checks the details', () => {
    expect(SCAN_NOTE).toMatch(/verification service/);
  });

  it('says a self-signed certificate was not checked by anyone else, and nothing was sent', () => {
    expect(SELF_SIGNED.meaning).toMatch(/No verification service has checked it/);
    expect(SCAN_NOTE_SELF).toMatch(/not sent to a verification service/);
    expect(`${SELF_SIGNED.name} ${SELF_SIGNED.meaning}`).not.toMatch(/verified/i);
  });

  it('is level 3 of the four-step meter', () => {
    expect(CHIP_LEVEL.level).toBe(3);
  });
});

describe('expiryState', () => {
  const now = new Date(2026, 11, 18);
  it('is valid well before the date, soon within 90 days, expired after it', () => {
    expect(expiryState('2034-04-15', now)?.kind).toBe('valid');
    expect(expiryState('2027-03-01', now)).toEqual({ kind: 'soon', days: 73 });
    expect(expiryState('2026-12-18', now)).toEqual({ kind: 'soon', days: 0 });
    expect(expiryState('2026-12-17', now)).toEqual({ kind: 'expired', days: -1 });
  });

  it('has no state without a valid date', () => {
    expect(expiryState(null, now)).toBeNull();
    expect(expiryState('340415', now)).toBeNull();
  });

  it('says it in words', () => {
    expect(expiryLabel({ kind: 'valid', days: 900 }, '15 Apr 2034')).toBe('Good until 15 Apr 2034');
    expect(expiryLabel({ kind: 'soon', days: 1 }, '19 Dec 2026')).toBe('Passport expires in 1 day');
    expect(expiryLabel({ kind: 'soon', days: 0 }, '18 Dec 2026')).toBe('Passport expires today');
    expect(expiryLabel({ kind: 'expired', days: -3 }, '15 Dec 2026')).toBe('Passport expired on 15 Dec 2026');
  });
});
