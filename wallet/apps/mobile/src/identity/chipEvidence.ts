import type { PassportResult } from 'expo-nfc-passport-reader';
import { Utils } from '@bsv/sdk';
import { AA_CHALLENGE_SCHEME, aaChallenge, type AaBinding } from 'identity-core';
import { CODE_LINE_FIELDS, type CodeLineField, type CodeLineMatch } from '../flow/codeLines';
import { isoDate } from './card';
import { deleteRecord, loadRecord, saveRecord, sealedFile, type SealedFileDeps } from './sealedRecord';

/**
 * What the passport chip proved when the certificate was made, kept with that certificate (a
 * sealed record, see sealedRecord.ts) and never in it: the certificate's fields are claims a
 * relying party sees, and this is evidence the holder chooses whether to show.
 *
 * Two parts:
 *  - What this phone found (access control, Chip Authentication, the Passive Authentication
 *    checks, Active Authentication). For the document screen; worth nothing to anyone else.
 *  - What anyone can check again without trusting the phone: the SOD (the issuing state's
 *    signature over the data group hashes), the code lines as the reader returns them (on Android
 *    rebuilt from DG1's parsed fields, so not byte-exact DG1; raw DG1 is a reader follow-up), DG14 and
 *    DG15 (the chip's keys, hashed in the SOD), and the chip's AA signature with what its
 *    challenge was derived from.
 *
 * Never DG11 (it can carry a personal number and an address) and never the photo.
 *
 * SECURITY: never log a record. The code lines hold the document number.
 */
export type ChipEvidenceRecord = {
  v: 1;
  serial: string;
  /** YYYY-MM-DD, this phone's date when the chip was read. */
  readAt: string;
  accessControl: PassportResult['accessControl'];
  chipAuthentication: PassportResult['chipAuthentication'];
  /** The three Passive Authentication checks, as this phone ran them. */
  passive: { signature: boolean; dataGroups: boolean; issuer: boolean };
  /**
   * Active Authentication on this phone. `not-verified`: the signature was checked and failed.
   * `unverifiable`: an EC key whose hash DG14 doesn't name, so the reader checked nothing (issue
   * 13 counts it as no supported AA). `not-signed`: the chip has an AA key (DG15) but gave no
   * signature on this read, which a copied chip would also do. `no-key`: the chip has no AA key.
   */
  active: 'verified' | 'not-verified' | 'unverifiable' | 'not-signed' | 'no-key';
  /** The machine-readable zone as the reader returns it; on Android rebuilt from DG1's parsed fields. */
  mrz: string;
  /** EF.SOD, base64 DER. */
  sod: string;
  dg14?: string;
  dg15?: string;
  /** Present when the chip signed. `binding` is null when the challenge was not derived from one. */
  aa?: { challenge: string; signature: string; binding: AaBinding | null };
  /** How the code lines the camera read compared with the chip's (flow/codeLines.ts). Absent when they were typed in. */
  codeLines?: CodeLineMatch;
};

const nativeDeps = () => sealedFile('chip-evidence.sealed', 'chipEvidence');

/** The record for a read, or null when the read carries no SOD: then there is no evidence. */
export function chipEvidenceRecord(
  serial: string,
  read: PassportResult,
  binding: AaBinding | null,
  now: Date,
  codeLines: CodeLineMatch | null = null
): ChipEvidenceRecord | null {
  const sod = read.verification.securityObject?.sod;
  if (sod === undefined || sod === '') return null;
  const { DG14: dg14, DG15: dg15 } = read.dataGroups;
  const aa = read.activeAuthentication;
  return {
    v: 1,
    serial,
    readAt: isoDate(now),
    accessControl: read.accessControl,
    chipAuthentication: read.chipAuthentication,
    passive: {
      signature: read.verification.documentSigningCertificateVerified,
      dataGroups: read.verification.passportDataNotTampered,
      issuer: read.verification.passportCorrectlySigned,
    },
    active:
      aa !== undefined
        ? aa.verified
          ? 'verified'
          : dg15 !== undefined && hashUnnamed(dg15, dg14)
            ? 'unverifiable'
            : 'not-verified'
        : dg15 !== undefined
          ? 'not-signed'
          : 'no-key',
    mrz: read.mrz,
    sod,
    ...(dg14 !== undefined ? { dg14 } : {}),
    ...(dg15 !== undefined ? { dg15 } : {}),
    ...(aa !== undefined
      ? { aa: { challenge: aa.challenge, signature: aa.signature, binding: binding !== null && signedFor(binding, aa.challenge) ? binding : null } }
      : {}),
    ...(codeLines !== null ? { codeLines } : {}),
  };
}

// DER-encoded OIDs, found by their bytes: the groups are small and the OIDs unambiguous, so no
// ASN.1 parser is needed to tell an EC key, or DG14's ActiveAuthenticationInfo, apart.
const EC_PUBLIC_KEY = [0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01]; // 1.2.840.10045.2.1
const ID_AA = [0x06, 0x06, 0x67, 0x81, 0x08, 0x01, 0x01, 0x05]; // 2.23.136.1.1.5

function contains(base64: string, needle: number[]): boolean {
  const hay = Utils.toArray(base64, 'base64');
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

/** An EC AA key needs DG14 to name its hash (ICAO 9303-11); without it the reader checks nothing. */
function hashUnnamed(dg15: string, dg14: string | undefined): boolean {
  return contains(dg15, EC_PUBLIC_KEY) && (dg14 === undefined || !contains(dg14, ID_AA));
}

function signedFor(binding: AaBinding, challenge: string): boolean {
  try {
    return aaChallenge(binding) === challenge;
  } catch {
    return false;
  }
}

const ACCESS = ['PACE', 'BAC', 'none'];
const CA = ['passed', 'failed', 'notSupported', 'notRun'];
const ACTIVE = ['verified', 'not-verified', 'unverifiable', 'not-signed', 'no-key'];
const str = (v: unknown): v is string => typeof v === 'string';
const optStr = (v: unknown): boolean => v === undefined || str(v);

function parseBinding(v: unknown): AaBinding | null | undefined {
  if (v === null) return null;
  const b = v as Partial<AaBinding> | undefined;
  if (b?.scheme !== AA_CHALLENGE_SCHEME || !str(b.identityKey) || !str(b.timestamp)) return undefined;
  return { scheme: b.scheme, identityKey: b.identityKey, timestamp: b.timestamp };
}

function parse(v: unknown): ChipEvidenceRecord | null {
  const r = v as Partial<ChipEvidenceRecord> | null;
  if (r === null || r.v !== 1 || !str(r.serial) || !str(r.readAt) || !str(r.mrz) || !str(r.sod)) return null;
  if (!ACCESS.includes(r.accessControl as string) || !CA.includes(r.chipAuthentication as string) || !ACTIVE.includes(r.active as string)) return null;
  const p = r.passive;
  if (typeof p?.signature !== 'boolean' || typeof p.dataGroups !== 'boolean' || typeof p.issuer !== 'boolean') return null;
  if (!optStr(r.dg14) || !optStr(r.dg15)) return null;
  let aa: ChipEvidenceRecord['aa'];
  if (r.aa !== undefined) {
    const binding = parseBinding(r.aa.binding);
    if (!str(r.aa.challenge) || !str(r.aa.signature) || binding === undefined) return null;
    aa = { challenge: r.aa.challenge, signature: r.aa.signature, binding };
  }
  let codeLines: CodeLineMatch | undefined;
  if (r.codeLines !== undefined) {
    const fields = (v: unknown): v is CodeLineField[] => Array.isArray(v) && v.every((f) => CODE_LINE_FIELDS.includes(f));
    if (!fields(r.codeLines.compared) || !fields(r.codeLines.mismatched)) return null;
    codeLines = { compared: r.codeLines.compared, mismatched: r.codeLines.mismatched };
  }
  return {
    v: 1,
    serial: r.serial,
    readAt: r.readAt,
    accessControl: r.accessControl!,
    chipAuthentication: r.chipAuthentication!,
    passive: { signature: p.signature, dataGroups: p.dataGroups, issuer: p.issuer },
    active: r.active!,
    mrz: r.mrz,
    sod: r.sod,
    ...(r.dg14 !== undefined ? { dg14: r.dg14 } : {}),
    ...(r.dg15 !== undefined ? { dg15: r.dg15 } : {}),
    ...(aa !== undefined ? { aa } : {}),
    ...(codeLines !== undefined ? { codeLines } : {}),
  };
}

export function saveChipEvidence(record: ChipEvidenceRecord, deps: SealedFileDeps = nativeDeps()): Promise<void> {
  return saveRecord(record, deps);
}

/** The evidence for certificate `serial`, or null (none, another certificate's, or the vault is locked). */
export function loadChipEvidence(serial: string, deps: SealedFileDeps = nativeDeps()): Promise<ChipEvidenceRecord | null> {
  return loadRecord(serial, parse, deps);
}

export function deleteChipEvidence(deps: SealedFileDeps = nativeDeps()): Promise<void> {
  return deleteRecord(deps, 'chip evidence');
}
