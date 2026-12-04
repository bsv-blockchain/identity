import { isIdentityKey } from './certifierChoice';

/**
 * Who issues the passport certificate, for the testing and dev phase. Self-signed needs no
 * server: the wallet signs its own certificate and the DID is a local did:key. The certifier
 * is used only when one is set (Settings > Testing > Certifier, defaulting to the build's
 * EXPO_PUBLIC_CERTIFIER_URL and _IDENTITY_KEY; src/issuer/certifierChoice.ts) and the user
 * picked it in Settings, where the toggle stays locked until /health answers.
 * Certifier mode also needs the wallet on a storage server: the DID step spends the certifier's
 * sponsorship from the holder's wallet, and coins and unconfirmed transactions are kept off
 * the phone's own database for now (src/storage/choice.ts).
 */

export type IssuerMode = 'self' | 'certifier';

export type Health = 'unknown' | 'checking' | 'up' | 'down';

export function parseIssuerMode(v: string | null): IssuerMode {
  return v === 'certifier' ? 'certifier' : 'self';
}

/** The mode the flow runs in: the stored choice, but never the certifier when the build has none or the data is on the phone. */
export function effectiveIssuer(stored: IssuerMode, configured: boolean, remoteStorage: boolean): IssuerMode {
  return configured && remoteStorage && stored === 'certifier' ? 'certifier' : 'self';
}

/** Whether the Settings toggle can be changed, and if not, the reason the hint shows. */
export function issuerToggle(configured: boolean, health: Health, remoteStorage: boolean): { enabled: boolean; hint: string | null } {
  if (!configured) {
    return {
      enabled: false,
      hint: 'No certifier is set, so certificates are self-signed. To use one you run, set it under Certifier.',
    };
  }
  if (!remoteStorage) {
    return {
      enabled: false,
      hint: 'The certifier needs the wallet on a storage server, and its data is on this phone. Set a storage server under Wallet storage first.',
    };
  }
  if (health === 'up') return { enabled: true, hint: null };
  if (health === 'down') {
    return { enabled: false, hint: "The certifier didn't respond, so certificates stay self-signed. Check it's running, or change it under Certifier." };
  }
  return { enabled: false, hint: 'Checking whether the certifier is reachable…' };
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** GET <url>/health: the body when it is 200 with { ok: true } within the timeout, else null. Never throws. */
async function health(url: string, fetchImpl: FetchLike, timeoutMs: number): Promise<{ identityKey?: unknown } | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(`${url.replace(/\/+$/, '')}/health`, { method: 'GET', signal: ctrl.signal });
    if (r.status !== 200) return null;
    const body = (await r.json()) as { ok?: unknown; identityKey?: unknown };
    return body?.ok === true ? body : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Whether the certifier answers /health. */
export async function checkCertifierHealth(url: string, fetchImpl: FetchLike = fetch, timeoutMs = 5000): Promise<boolean> {
  return (await health(url, fetchImpl, timeoutMs)) !== null;
}

/** The identity key the certifier reports on /health, or null if it is down or reports none. */
export async function fetchCertifierKey(url: string, fetchImpl: FetchLike = fetch, timeoutMs = 5000): Promise<string | null> {
  const key = (await health(url, fetchImpl, timeoutMs))?.identityKey;
  return typeof key === 'string' && isIdentityKey(key) ? key : null;
}
