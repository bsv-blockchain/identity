import { File, Paths } from 'expo-file-system';
import { openBlob, sealBlob } from '../platform/keyVault';

/**
 * The passport photo the home card shows, kept on this phone only. Written once the certificate
 * is in the wallet (never for an abandoned or failed flow), sealed under the wallet state key and
 * tied to that certificate's serial number. One photo at a time: the card shows the newest
 * certificate. Removed by Settings > Remove photo, Delete everything and replacing the wallet.
 *
 * The file sits in the app's documents folder: Android's backup rules (expo-secure-store's) back
 * up SharedPreferences only, so it stays off Google's backup; an iOS device backup carries it
 * sealed, like the wallet database, and only this wallet's key opens it.
 *
 * SECURITY: never log the photo.
 */
export type PortraitDeps = {
  read(): Promise<string | null>;
  write(content: string): void;
  remove(): void;
  exists(): boolean;
  seal(value: string): string;
  /** null when it will never open; throws when the vault is locked. */
  open(raw: string): string | null;
};

type PhotoRecord = { serial: string; jpeg: string };

function nativeDeps(): PortraitDeps {
  const file = () => new File(Paths.document, 'card-photo.sealed');
  return {
    read: async () => (file().exists ? file().text() : null),
    write: (content) => file().write(content),
    remove: () => {
      if (file().exists) file().delete();
    },
    exists: () => file().exists,
    seal: (value) => sealBlob('portrait', value),
    open: (raw) => openBlob('portrait', raw),
  };
}

/** Keeps `jpeg` (base64) for the certificate `serial`. A read without a photo removes the old one. */
export async function savePortrait(serial: string, jpeg: string | undefined, deps: PortraitDeps = nativeDeps()): Promise<void> {
  if (jpeg === undefined || jpeg === '') {
    deps.remove();
    return;
  }
  deps.write(deps.seal(JSON.stringify({ serial, jpeg } satisfies PhotoRecord)));
}

/** The photo for certificate `serial`, or null (none, another certificate's, or the vault is locked). */
export async function loadPortrait(serial: string, deps: PortraitDeps = nativeDeps()): Promise<string | null> {
  const raw = await deps.read();
  if (raw === null) return null;
  let plain: string | null;
  try {
    plain = deps.open(raw);
  } catch {
    return null; // Locked: the photo is fine, just not readable yet.
  }
  const rec = parse(plain);
  if (rec === null) {
    deps.remove(); // Another wallet's or corrupt: it can never open.
    return null;
  }
  return rec.serial === serial ? rec.jpeg : null;
}

function parse(plain: string | null): PhotoRecord | null {
  if (plain === null) return null;
  try {
    const r = JSON.parse(plain) as Partial<PhotoRecord>;
    return typeof r.serial === 'string' && typeof r.jpeg === 'string' ? { serial: r.serial, jpeg: r.jpeg } : null;
  } catch {
    return null;
  }
}

export function hasPortrait(deps: PortraitDeps = nativeDeps()): boolean {
  return deps.exists();
}

/** Removes the photo, and throws if the file is still there afterwards. */
export async function deletePortrait(deps: PortraitDeps = nativeDeps()): Promise<void> {
  deps.remove();
  if (deps.exists()) throw new Error("The photo couldn't be removed from this phone. Try again.");
}
