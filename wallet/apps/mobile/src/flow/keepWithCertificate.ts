import { deleteFaceCheck, saveFaceCheck } from '../face/faceCheckStore';
import { isoDate } from '../identity/card';
import { keepPortrait } from '../identity/photoChoice';
import type { FlowState } from './useFlowStore';

/**
 * What the flow keeps on this phone once a certificate is in the wallet, tied to its serial: the
 * card photo if the holder chose to keep it, and the result of the face check if one was run on
 * this read. A newer certificate
 * without a face check removes the older result. Best effort: a failure here leaves the card
 * with initials or no face check row, never a failed issuance.
 *
 * Callers pass the flow as it was when issuance started. No read means the flow was cleared
 * meanwhile, and then nothing is kept or removed: an empty flow is not "no photo".
 */
export async function keepWithCertificate(
  serial: string,
  flow: { read: { originalFacePhoto?: string } | null; faceCheck: FlowState['faceCheck'] }
): Promise<void> {
  if (flow.read === null) return;
  await keepPortrait(serial, flow.read?.originalFacePhoto).catch(() => undefined);
  const fc = flow.faceCheck;
  await (fc === null
    ? deleteFaceCheck()
    : saveFaceCheck({ serial, liveness: 'passed', match: fc.match, score: fc.score, source: 'flow', checkedAt: isoDate(new Date()) })
  ).catch(() => undefined);
}
