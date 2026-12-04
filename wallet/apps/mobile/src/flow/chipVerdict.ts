import type { PassportVerification } from 'expo-nfc-passport-reader';

export type ChipVerdict =
  | { kind: 'issuer-confirmed'; canContinue: true }
  | { kind: 'issuer-unknown'; canContinue: true }
  | { kind: 'signature-mismatch'; canContinue: false };

type Checks = Pick<PassportVerification, 'passportCorrectlySigned' | 'documentSigningCertificateVerified' | 'passportDataNotTampered'>;

/**
 * The on-phone Passive Authentication verdict for "Passport read". A broken SOD signature
 * or data that does not match it is final: nothing is sent on. An issuer the phone cannot
 * establish (no master list) is not, since the certifier checks the chain itself.
 */
export function chipVerdict(v: Checks): ChipVerdict {
  if (!v.documentSigningCertificateVerified || !v.passportDataNotTampered) return { kind: 'signature-mismatch', canContinue: false };
  return v.passportCorrectlySigned ? { kind: 'issuer-confirmed', canContinue: true } : { kind: 'issuer-unknown', canContinue: true };
}
