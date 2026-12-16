import { File, Paths } from 'expo-file-system';
import { openBlob, sealBlob, type BlobName } from '../platform/keyVault';

/**
 * One record per certificate, kept in a file on this phone and sealed under the wallet state
 * key: the card photo (portrait.ts) and the face check result (face/faceCheckStore.ts). One record
 * at a time, for the newest certificate; a record for another serial reads as none.
 *
 * The file sits in the app's documents folder: Android's backup rules (expo-secure-store's) back
 * up SharedPreferences only, so it stays off Google's backup; an iOS device backup carries it
 * sealed, like the wallet database, and only this wallet's key opens it.
 *
 * SECURITY: never log a record.
 */
export type SealedFileDeps = {
  read(): Promise<string | null>;
  write(content: string): void;
  remove(): void;
  exists(): boolean;
  seal(value: string): string;
  /** null when it will never open; throws when the vault is locked. */
  open(raw: string): string | null;
};

export function sealedFile(fileName: string, blob: BlobName): SealedFileDeps {
  const file = () => new File(Paths.document, fileName);
  return {
    read: async () => (file().exists ? file().text() : null),
    write: (content) => file().write(content),
    remove: () => {
      if (file().exists) file().delete();
    },
    exists: () => file().exists,
    seal: (value) => sealBlob(blob, value),
    open: (raw) => openBlob(blob, raw),
  };
}

export async function saveRecord<T extends { serial: string }>(record: T, deps: SealedFileDeps): Promise<void> {
  deps.write(deps.seal(JSON.stringify(record)));
}

/** The record for `serial`, or null (none, another certificate's, or the vault is locked). */
export async function loadRecord<T extends { serial: string }>(
  serial: string,
  parse: (value: unknown) => T | null,
  deps: SealedFileDeps
): Promise<T | null> {
  const raw = await deps.read();
  if (raw === null) return null;
  let plain: string | null;
  try {
    plain = deps.open(raw);
  } catch {
    return null; // Locked: the record is fine, just not readable yet.
  }
  let rec: T | null = null;
  if (plain !== null) {
    try {
      rec = parse(JSON.parse(plain));
    } catch {
      rec = null;
    }
  }
  if (rec === null) {
    deps.remove(); // Another wallet's or corrupt: it can never open.
    return null;
  }
  return rec.serial === serial ? rec : null;
}

/** Removes the record, and throws if the file is still there afterwards. */
export async function deleteRecord(deps: SealedFileDeps, what: string): Promise<void> {
  deps.remove();
  if (deps.exists()) throw new Error(`The ${what} couldn't be removed from this phone. Try again.`);
}
