import type { BacKey, PassportResult } from 'expo-nfc-passport-reader';
import { codeLinesOf, type ScannedCodeLines } from '../flow/codeLines';
import fixtures from './testPassports.json';

/**
 * Dev only: synthetic Utopia passports (services/certifier/scripts/make-test-passports.ts) that
 * stand in for the camera scan and the chip read on emulators. Their SODs verify only against
 * the test CSCA in services/certifier/test-passports/csca.pem, which a certifier trusts only
 * when CSCA_PEM_PATH points there, and never with CHAIN=main. Reach this module only behind
 * `__DEV__`, so release bundles leave it out.
 */
export type TestPassport = (typeof fixtures)[number];

export const TEST_PASSPORTS: readonly TestPassport[] = fixtures;

/** A drawn grey silhouette (120x160 JPEG), standing in for the chip's DG2 portrait on every test passport. */
export const TEST_PORTRAIT =
  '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';

export function testPassportFlow(p: TestPassport): { bacKey: BacKey; scanned: ScannedCodeLines; read: PassportResult } {
  const scanned = codeLinesOf(p.mrz);
  if (scanned === null) throw new Error(`test passport ${p.label}: its MRZ does not parse`);
  return {
    bacKey: { documentNo: p.documentNo, birthDate: p.birthDate, expiryDate: p.expiryDate },
    // As a camera scan of the photo page would give, so the code-line check runs on emulators.
    scanned,
    read: {
      firstName: p.firstName,
      lastName: p.lastName,
      gender: p.gender,
      nationality: p.nationality,
      documentNo: p.documentNo,
      birthDate: p.birthDate,
      expiryDate: p.expiryDate,
      mrz: p.mrz,
      originalFacePhoto: TEST_PORTRAIT,
      // As a phone with no master list for Utopia reports a genuine chip: signature and hashes
      // fine, issuer not established here. The certifier re-checks all of it against the test CSCA.
      verification: {
        passportCorrectlySigned: false,
        documentSigningCertificateVerified: true,
        passportDataNotTampered: true,
        errors: [],
        securityObject: { sod: p.sod, hashAlgorithm: 'SHA-256', dataGroupHashes: [] },
      },
      // The test passports have no DG14 or DG15: no chip keys, so no Chip or Active
      // Authentication, as on a passport whose chip has neither.
      accessControl: 'BAC',
      chipAuthentication: 'notSupported',
      dataGroups: {},
    },
  };
}
