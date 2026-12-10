import type { PassportVerification } from 'expo-nfc-passport-reader';

export type ChipVerdict =
  | { kind: 'issuer-confirmed'; canContinue: true }
  | { kind: 'issuer-unknown'; canContinue: true }
  /** The phone couldn't run the check (an algorithm or structure it can't handle). Not a mismatch; the certifier checks again. */
  | { kind: 'not-checked'; canContinue: true; reason: string }
  /** The signed data or a data group really doesn't match. `reread`: a data group, where a read cut short looks the same. */
  | { kind: 'signature-mismatch'; canContinue: false; reread: boolean; reason: string };

type Checks = Pick<PassportVerification, 'passportCorrectlySigned' | 'documentSigningCertificateVerified' | 'passportDataNotTampered' | 'errors'>;

// The reader's own wording (expo-nfc-passport-reader, verification.errors) for checks it couldn't run.
const COULD_NOT_CHECK = [/^Could not verify the SOD signature/, /^Unsupported SOD digest algorithm/, /^Could not read the data group hashes/, /^No data groups were available/];
const DATA_GROUP_MISMATCH = /^DG\d+ does not match its hash/;

/**
 * The on-phone Passive Authentication verdict for "Passport read". A signature or data group
 * that doesn't match is final: nothing is sent on. A check the phone couldn't run is not a
 * mismatch: it says so, and the certifier, which checks again, decides. An issuer the phone can't
 * establish (no master list) is not either, for the same reason. The reader's reason travels with
 * the verdict so the screen can show it.
 */
export function chipVerdict(v: Checks): ChipVerdict {
  if (v.documentSigningCertificateVerified && v.passportDataNotTampered) {
    return v.passportCorrectlySigned ? { kind: 'issuer-confirmed', canContinue: true } : { kind: 'issuer-unknown', canContinue: true };
  }
  const errors = v.errors ?? [];
  const groups = errors.filter((e) => DATA_GROUP_MISMATCH.test(e));
  const unchecked = errors.filter((e) => COULD_NOT_CHECK.some((re) => re.test(e)));
  const other = errors.filter((e) => !groups.includes(e) && !unchecked.includes(e) && !/^The Document Signer certificate does not chain/.test(e));
  if (groups.length > 0) return { kind: 'signature-mismatch', canContinue: false, reread: true, reason: groups.join(' ') };
  if (unchecked.length > 0 && other.length === 0) return { kind: 'not-checked', canContinue: true, reason: unchecked.join(' ') };
  return { kind: 'signature-mismatch', canContinue: false, reread: false, reason: other.join(' ') };
}
