import { deleteRecord, loadRecord, saveRecord, sealedFile, type SealedFileDeps } from '../identity/sealedRecord';
import type { MatchVerdict } from './faceEmbed';

/**
 * The result of the opt-in face check, kept with the certificate it was run for (a sealed
 * record, see identity/sealedRecord.ts). Self-checked on this phone: it changes no level, verdict
 * or anything a relying party sees (passport-reading spec, "Biometric demonstration stays a
 * demonstration"). Holds the outcome and score only; never a face, image or embedding.
 */
export type FaceCheckRecord = {
  serial: string;
  /** Only a passed liveness run reaches a comparison, so only a pass is ever recorded. */
  liveness: 'passed';
  match: MatchVerdict;
  /** Cosine similarity, kept because the match bands are uncalibrated placeholders. */
  score: number;
  /** In the passport flow (the chip photo just read) or later from the document screen (the card photo). */
  source: 'flow' | 'document';
  /** YYYY-MM-DD. */
  checkedAt: string;
};

const nativeDeps = () => sealedFile('face-check.sealed', 'faceCheck');
const MATCHES: readonly string[] = ['match', 'no-match', 'inconclusive'];

function parse(v: unknown): FaceCheckRecord | null {
  const r = v as Partial<FaceCheckRecord> | null;
  if (r === null || typeof r.serial !== 'string' || r.liveness !== 'passed') return null;
  if (typeof r.match !== 'string' || !MATCHES.includes(r.match) || typeof r.score !== 'number') return null;
  if ((r.source !== 'flow' && r.source !== 'document') || typeof r.checkedAt !== 'string') return null;
  return { serial: r.serial, liveness: 'passed', match: r.match, score: r.score, source: r.source, checkedAt: r.checkedAt };
}

export function saveFaceCheck(record: FaceCheckRecord, deps: SealedFileDeps = nativeDeps()): Promise<void> {
  return saveRecord(record, deps);
}

export function loadFaceCheck(serial: string, deps: SealedFileDeps = nativeDeps()): Promise<FaceCheckRecord | null> {
  return loadRecord(serial, parse, deps);
}

export function deleteFaceCheck(deps: SealedFileDeps = nativeDeps()): Promise<void> {
  return deleteRecord(deps, 'face check result');
}
