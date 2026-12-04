/**
 * Which certifier issues passport certificates, for the testing and dev phase. A tester can set
 * their own (Settings > Testing > Certifier), so a showcase can run against a certifier they host
 * for their own passport; with nothing set, the build's EXPO_PUBLIC_CERTIFIER_URL and
 * _IDENTITY_KEY are the default. None means certificates are self-signed (src/issuer/mode.ts).
 */
export type Certifier = { url: string; identityKey: string };

const NONE = 'none';

/** Why this URL can't be the certifier, or null when it can. The rule @bsv/sdk applies at issuance. */
export function certifierUrlProblem(url: string): string | null {
  if (url === '') return 'Enter the certifier address.';
  if (url !== url.trim()) return 'Remove the spaces around the address.';
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return 'Enter the full address, starting with https://';
  }
  if (u.protocol !== 'https:') return 'The address must use https.';
  if (u.username !== '' || u.password !== '' || u.search !== '' || u.hash !== '') {
    return 'The address cannot have a user name, password, query or #fragment.';
  }
  const host = u.hostname.toLowerCase();
  const labels = host.split('.');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    /^\d+(?:\.\d+){0,3}$/.test(host) ||
    host.includes(':') ||
    labels.length < 2 ||
    labels.some((l) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))
  ) {
    return 'Certificates can only come from a public hostname (no localhost or IP address). Put the certifier behind an HTTPS tunnel.';
  }
  return null;
}

/** A compressed secp256k1 public key in lowercase hex. */
export function isIdentityKey(k: string): boolean {
  return /^0[23][0-9a-f]{64}$/.test(k);
}

function usable(url: unknown, identityKey: unknown): Certifier | null {
  if (typeof url !== 'string' || typeof identityKey !== 'string') return null;
  if (certifierUrlProblem(url) !== null || !isIdentityKey(identityKey)) return null;
  return { url: url.replace(/\/+$/, ''), identityKey };
}

/** The stored certifier; with nothing stored, the build's, if usable; else none. */
export function parseCertifier(stored: string | null, env: { url: string | undefined; identityKey: string | undefined }): Certifier | null {
  if (stored === NONE) return null;
  if (stored === null) return usable(env.url, env.identityKey);
  try {
    const c = JSON.parse(stored) as { url?: unknown; identityKey?: unknown };
    return usable(c?.url, c?.identityKey);
  } catch {
    return null;
  }
}

export function serializeCertifier(c: Certifier | null): string {
  return c === null ? NONE : JSON.stringify({ url: c.url, identityKey: c.identityKey });
}

/** Short text for Settings. */
export function certifierLabel(c: Certifier | null): string {
  return c === null ? 'None' : new URL(c.url).host;
}
