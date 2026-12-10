import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { verifyMasterList } from 'expo-nfc-passport-reader';
import { masterListUrl } from '../config';
import { refreshMasterList, type RefreshDeps, type RefreshMeta, type RefreshResult } from './masterListRefresh';

/**
 * The CSCA master list the reader checks a passport's issuer against: a newer signed list
 * fetched after install when there is one (masterListRefresh.ts), otherwise the one bundled at
 * build time (assets/master-list/masterList.pem, put there by scripts/bundle-master-list.mjs).
 * Without either, the read still works but the phone can't establish the issuer.
 */

let bundled: Promise<string | undefined> | null = null;

async function locateBundled(): Promise<string | undefined> {
  let mod: number;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- must stay a require: Metro only treats a require inside try as optional
    mod = require('../../assets/master-list/masterList.pem');
  } catch {
    return undefined;
  }
  const asset = await Asset.fromModule(mod).downloadAsync();
  if (asset.localUri === null) return undefined;
  return decodeURIComponent(asset.localUri.replace(/^file:\/\//, ''));
}

function bundledPath(): Promise<string | undefined> {
  bundled ??= locateBundled().catch(() => {
    bundled = null;
    return undefined;
  });
  return bundled;
}

const listDir = () => new Directory(Paths.document, 'master-list');
const adoptedFile = () => new File(Paths.document, 'master-list', 'adopted.ml');
const metaFile = () => new File(Paths.document, 'master-list', 'adopted.json');
const candidateFile = () => new File(Paths.cache, 'master-list-candidate.ml');
const pathOf = (f: File) => decodeURIComponent(f.uri.replace(/^file:\/\//, ''));

/** Absolute path of the list to read against, or undefined when the phone has none. */
export async function masterListPath(): Promise<string | undefined> {
  const adopted = adoptedFile();
  return adopted.exists ? pathOf(adopted) : bundledPath();
}

function ensureDir(): void {
  const d = listDir();
  if (!d.exists) d.create({ intermediates: true });
}

function nativeDeps(url: string | null): RefreshDeps {
  return {
    url,
    now: Date.now(),
    readMeta: async () => {
      const f = metaFile();
      if (!f.exists) return null;
      try {
        const m = JSON.parse(f.textSync()) as Partial<RefreshMeta>;
        return typeof m.count === 'number' && typeof m.checkedAt === 'number' ? { count: m.count, checkedAt: m.checkedAt } : null;
      } catch {
        return null;
      }
    },
    writeMeta: async (m) => {
      ensureDir();
      metaFile().write(JSON.stringify(m));
    },
    download: async (u) => {
      const res = await fetch(u);
      if (!res.ok) throw new Error(`master list: ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    },
    writeCandidate: async (bytes) => {
      // A fresh file each time, so a partly written old one is never verified in its place.
      const f = candidateFile();
      if (f.exists) f.delete();
      f.create();
      f.write(bytes);
      return pathOf(f);
    },
    verify: (path) => verifyMasterList(path),
    adopt: async () => {
      ensureDir();
      await candidateFile().move(adoptedFile(), { overwrite: true });
    },
    discard: async () => {
      const f = candidateFile();
      if (f.exists) f.delete();
    },
    bundledCount: async () => {
      const p = await bundledPath();
      return p === undefined ? 0 : (await verifyMasterList(p)).certificateCount;
    },
  };
}

/** Checks for a newer signed list (at most weekly), in the background. Never throws. */
export function refreshMasterListInBackground(): Promise<RefreshResult> {
  return Promise.resolve()
    .then(() => refreshMasterList(nativeDeps(masterListUrl())))
    .catch((): RefreshResult => 'failed');
}
