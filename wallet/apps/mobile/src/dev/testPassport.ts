import type { BacKey, PassportResult } from 'expo-nfc-passport-reader';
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

export function testPassportFlow(p: TestPassport): { bacKey: BacKey; read: PassportResult } {
  return {
    bacKey: { documentNo: p.documentNo, birthDate: p.birthDate, expiryDate: p.expiryDate },
    read: {
      firstName: p.firstName,
      lastName: p.lastName,
      gender: p.gender,
      nationality: p.nationality,
      documentNo: p.documentNo,
      birthDate: p.birthDate,
      expiryDate: p.expiryDate,
      mrz: p.mrz,
      // As a phone with no master list for Utopia reports a genuine chip: signature and hashes
      // fine, issuer not established here. The certifier re-checks all of it against the test CSCA.
      verification: {
        passportCorrectlySigned: false,
        documentSigningCertificateVerified: true,
        passportDataNotTampered: true,
        errors: [],
        securityObject: { sod: p.sod, hashAlgorithm: 'SHA-256', dataGroupHashes: [] },
      },
    },
  };
}
