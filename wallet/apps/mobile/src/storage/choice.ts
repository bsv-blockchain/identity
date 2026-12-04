/**
 * Where the wallet keeps its data (certificates, and in certifier mode its coins and
 * transactions). The key never leaves the phone either way. On this phone is the default: no
 * server is needed for self-signed certificates. A storage server (wallet-infra) is the
 * Settings > Testing option, for certifier mode and for developers running their own.
 */
export type StorageChoice = { kind: 'local' } | { kind: 'remote'; url: string };

const LOCAL = 'local';

/** The same rule wallet-toolbox's StorageClient applies: https, or http on this device only. */
function isLoopback(host: string): boolean {
  const h = host.toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.localhost');
}

/** Why this URL can't be the storage server, or null when it can. */
export function storageUrlProblem(url: string): string | null {
  if (url === '') return 'Enter the storage server address.';
  if (url !== url.trim()) return 'Remove the spaces around the address.';
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return 'Enter the full address, starting with https://';
  }
  if (u.username !== '' || u.password !== '' || u.search !== '' || u.hash !== '') {
    return 'The address cannot have a user name, password, query or #fragment.';
  }
  if (u.protocol === 'https:') return null;
  if (u.protocol === 'http:' && isLoopback(u.hostname)) return null;
  if (u.protocol === 'http:' && u.hostname === '10.0.2.2') {
    return 'Plain http only works for localhost. On the Android emulator, run adb reverse tcp:8098 tcp:8098 and use http://localhost:8098.';
  }
  return 'The address must use https (plain http only works for localhost).';
}

/** The stored choice; with none stored, the build's EXPO_PUBLIC_WALLET_STORAGE_URL if usable, else this phone. */
export function parseStorageChoice(stored: string | null, envUrl: string | undefined): StorageChoice {
  if (stored === LOCAL) return { kind: 'local' };
  const url = stored ?? envUrl;
  if (url === undefined || url === '' || storageUrlProblem(url) !== null) return { kind: 'local' };
  return { kind: 'remote', url };
}

export function serializeStorageChoice(c: StorageChoice): string {
  return c.kind === 'local' ? LOCAL : c.url;
}

/** Short text for Settings: where the data is. */
export function storageLabel(c: StorageChoice): string {
  return c.kind === 'local' ? 'On this phone' : new URL(c.url).host;
}

export function sameStorage(a: StorageChoice, b: StorageChoice): boolean {
  return serializeStorageChoice(a) === serializeStorageChoice(b);
}
