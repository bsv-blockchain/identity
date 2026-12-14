import { deleteRecord, loadRecord, saveRecord, sealedFile, type SealedFileDeps } from './sealedRecord';

/**
 * The passport photo the home card shows, kept on this phone only (a sealed record, see
 * sealedRecord.ts). Written once the certificate is in the wallet (never for an abandoned or
 * failed flow) and tied to that certificate's serial number. Removed by Settings > Remove photo,
 * Delete everything and replacing the wallet.
 *
 * SECURITY: never log the photo.
 */
export type PortraitDeps = SealedFileDeps;

type PhotoRecord = { serial: string; jpeg: string };

const nativeDeps = () => sealedFile('card-photo.sealed', 'portrait');

function parse(v: unknown): PhotoRecord | null {
  const r = v as Partial<PhotoRecord> | null;
  return r !== null && typeof r.serial === 'string' && typeof r.jpeg === 'string' ? { serial: r.serial, jpeg: r.jpeg } : null;
}

/** Keeps `jpeg` (base64) for the certificate `serial`. A read without a photo removes the old one. */
export async function savePortrait(serial: string, jpeg: string | undefined, deps: PortraitDeps = nativeDeps()): Promise<void> {
  if (jpeg === undefined || jpeg === '') {
    deps.remove();
    return;
  }
  await saveRecord<PhotoRecord>({ serial, jpeg }, deps);
}

/** The photo for certificate `serial`, or null (none, another certificate's, or the vault is locked). */
export async function loadPortrait(serial: string, deps: PortraitDeps = nativeDeps()): Promise<string | null> {
  return (await loadRecord(serial, parse, deps))?.jpeg ?? null;
}

/** Removes the photo, and throws if the file is still there afterwards. */
export function deletePortrait(deps: PortraitDeps = nativeDeps()): Promise<void> {
  return deleteRecord(deps, 'photo');
}
