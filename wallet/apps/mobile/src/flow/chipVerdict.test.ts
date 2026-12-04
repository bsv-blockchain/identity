import { describe, expect, it } from 'vitest';
import { chipVerdict } from './chipVerdict';

const v = (passportCorrectlySigned: boolean, documentSigningCertificateVerified: boolean, passportDataNotTampered: boolean) => ({
  passportCorrectlySigned,
  documentSigningCertificateVerified,
  passportDataNotTampered,
});

describe('chipVerdict', () => {
  it('all checks pass: issuer confirmed, continue', () => {
    expect(chipVerdict(v(true, true, true))).toEqual({ kind: 'issuer-confirmed', canContinue: true });
  });

  it('issuer not established on the phone: continue, the certifier checks it', () => {
    expect(chipVerdict(v(false, true, true))).toEqual({ kind: 'issuer-unknown', canContinue: true });
  });

  it.each([
    ['signature not verified', v(true, false, true)],
    ['data altered', v(true, true, false)],
    ['both', v(true, false, false)],
    ['SOD unreadable (all false)', v(false, false, false)],
  ])('%s: named mismatch state, no continue', (_n, verification) => {
    expect(chipVerdict(verification)).toEqual({ kind: 'signature-mismatch', canContinue: false });
  });
});
