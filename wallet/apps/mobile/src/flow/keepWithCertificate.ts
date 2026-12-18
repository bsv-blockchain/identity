import type { PassportResult } from 'expo-nfc-passport-reader';
import { deleteFaceCheck, saveFaceCheck } from '../face/faceCheckStore';
import { isoDate } from '../identity/card';
import { chipEvidenceRecord, deleteChipEvidence, saveChipEvidence } from '../identity/chipEvidence';
import { keepPortrait } from '../identity/photoChoice';
import { compareCodeLines } from './codeLines';
import type { FlowState } from './useFlowStore';

/**
 * What the flow keeps on this phone once a certificate is in the wallet, tied to its serial: the
 * card photo if the holder chose to keep it, the result of the face check if one was run on
 * this read, and the chip's evidence (identity/chipEvidence.ts) with how the scanned code
 * lines compared with the chip's. A newer certificate without a
 * face check, or whose read carried no signed data, removes the older one. Best effort: a failure
 * here leaves the card with initials, or a document screen without these rows, never a failed
 * issuance.
 *
 * Callers pass the flow as it was when issuance started. No read means the flow was cleared
 * meanwhile, and then nothing is kept or removed: an empty flow is not "no photo".
 */
export async function keepWithCertificate(
  serial: string,
  flow: { read: PassportResult | null; faceCheck: FlowState['faceCheck']; aaBinding: FlowState['aaBinding']; scanned: FlowState['scanned'] }
): Promise<void> {
  if (flow.read === null) return;
  await keepPortrait(serial, flow.read.originalFacePhoto).catch(() => undefined);
  const fc = flow.faceCheck;
  await (fc === null
    ? deleteFaceCheck()
    : saveFaceCheck({ serial, liveness: 'passed', match: fc.match, score: fc.score, source: 'flow', checkedAt: isoDate(new Date()) })
  ).catch(() => undefined);
  // Scanned but the chip's lines don't parse: nothing compared, which is not the same as typed in.
  const codeLines = flow.scanned === null ? null : (compareCodeLines(flow.scanned, flow.read.mrz) ?? { compared: [], mismatched: [] });
  const evidence = chipEvidenceRecord(serial, flow.read, flow.aaBinding, new Date(), codeLines);
  await (evidence === null ? deleteChipEvidence() : saveChipEvidence(evidence)).catch(() => undefined);
}
