import { Asset } from 'expo-asset';

/**
 * Absolute path of the bundled CSCA master list, or undefined when the build has none.
 *
 * The file (assets/master-list/masterList.pem) is gitignored and may be absent; the
 * require sits in a try so Metro treats it as optional and the bundle still builds.
 * Without it the read works but the reader cannot establish the issuer. The reader
 * fails a read outright if given a path that does not exist, so none is passed then.
 */
let pending: Promise<string | undefined> | null = null;

async function locate(): Promise<string | undefined> {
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

export function masterListPath(): Promise<string | undefined> {
  pending ??= locate().catch(() => {
    pending = null;
    return undefined;
  });
  return pending;
}
