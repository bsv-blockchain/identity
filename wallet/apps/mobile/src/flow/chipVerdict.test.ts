import { describe, expect, it } from 'vitest';
import { chipVerdict } from './chipVerdict';

const v = (passportCorrectlySigned: boolean, documentSigningCertificateVerified: boolean, passportDataNotTampered: boolean, errors: string[] = []) => ({
  passportCorrectlySigned,
  documentSigningCertificateVerified,
  passportDataNotTampered,
  errors,
});

describe('chipVerdict', () => {
  it('all checks pass: issuer confirmed, continue', () => {
    expect(chipVerdict(v(true, true, true))).toEqual({ kind: 'issuer-confirmed', canContinue: true });
  });

  it('issuer not established on the phone: continue, the certifier checks it', () => {
    expect(chipVerdict(v(false, true, true, ['The Document Signer certificate does not chain to a trusted CSCA: x']))).toEqual({
      kind: 'issuer-unknown',
      canContinue: true,
    });
  });

  it.each([
    ['signature not verified', v(true, false, true, ['The SOD signature does not verify under the Document Signer certificate'])],
    ['no reason given', v(true, false, false)],
    ['SOD unreadable (all false)', v(false, false, false)],
  ])('%s: a mismatch, no continue', (_n, verification) => {
    expect(chipVerdict(verification)).toMatchObject({ kind: 'signature-mismatch', canContinue: false, reread: false });
  });

  it('a data group that does not match its hash is a mismatch, and reading the chip again may fix it (a read cut short)', () => {
    const r = chipVerdict(v(true, true, false, ['DG2 does not match its hash in the SOD']));
    expect(r).toEqual({ kind: 'signature-mismatch', canContinue: false, reread: true, reason: 'DG2 does not match its hash in the SOD' });
  });

  it.each([
    ['an algorithm the phone cannot run', v(false, false, true, ['Could not verify the SOD signature: unsupported algorithm 1.2.840.113549.1.1.10'])],
    ['an unsupported digest', v(false, true, false, ['Unsupported SOD digest algorithm SHA-224: no provider'])],
    ['hashes it could not read', v(false, true, false, ['Could not read the data group hashes from the SOD: bad tag'])],
  ])('%s: the phone could not check, which is not a mismatch', (_n, verification) => {
    const r = chipVerdict(verification);
    expect(r).toMatchObject({ kind: 'not-checked', canContinue: true });
    expect('reason' in r && r.reason).toBe(verification.errors[0]);
  });

  it('a real mismatch outweighs a check the phone could not run', () => {
    const r = chipVerdict(v(false, false, false, ['Could not verify the SOD signature: x', 'DG1 does not match its hash in the SOD']));
    expect(r.kind).toBe('signature-mismatch');
  });
});
