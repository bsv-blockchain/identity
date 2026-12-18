import { certifierClaims } from 'identity-core';
import { describe, expect, it } from 'vitest';
import { chipVerdict } from '../flow/chipVerdict';
import { compareCodeLines } from '../flow/codeLines';
import { TEST_PASSPORTS, TEST_PORTRAIT, testPassportFlow } from './testPassport';
import fixtures from './testPassports.json';

describe('testPassportFlow', () => {
  it('offers every committed test passport', () => {
    expect(TEST_PASSPORTS.map((p) => p.label)).toEqual(fixtures.map((f) => f.label));
  });

  it.each(fixtures.map((f, i) => [f.label, i] as const))('%s: a read the chip screen lets through to the certifier', (_l, i) => {
    const f = fixtures[i]!;
    const { bacKey, read } = testPassportFlow(TEST_PASSPORTS[i]!);
    expect(bacKey).toEqual({ documentNo: f.documentNo, birthDate: f.birthDate, expiryDate: f.expiryDate });
    // No master list on the phone for Utopia: the certifier establishes the issuer.
    expect(chipVerdict(read.verification)).toEqual({ kind: 'issuer-unknown', canContinue: true });
    expect(read.verification.securityObject?.sod).toBe(f.sod);
    expect(read.originalFacePhoto).toBe(TEST_PORTRAIT);
    expect(certifierClaims(read)).toMatchObject({ surname: f.lastName, birthDate: f.birthDate, nationality: 'UTO' });
  });

  it.each(fixtures.map((f, i) => [f.label, i] as const))('%s: stands in for a camera scan whose code lines match the chip', (_l, i) => {
    const { scanned, read } = testPassportFlow(TEST_PASSPORTS[i]!);
    const result = compareCodeLines(scanned, read.mrz)!;
    expect(result.compared).toContain('surname');
    expect(result.mismatched).toEqual([]);
  });
});
