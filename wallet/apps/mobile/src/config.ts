// Runtime config from EXPO_PUBLIC_* (inlined by Metro at bundle time; see README "Config").
// Read through functions so a missing value is an error on the screen that needs it, not at import.

export type Chain = 'test' | 'main';

export function chain(): Chain {
  const c = process.env.EXPO_PUBLIC_CHAIN ?? 'test';
  if (c !== 'test' && c !== 'main') throw new Error(`EXPO_PUBLIC_CHAIN must be 'test' or 'main', got '${c}'`);
  return c;
}

function required(name: string, value: string | undefined): string {
  if (value === undefined || value === '') throw new Error(`${name} is not set. Set it and rebuild the bundle.`);
  return value;
}

/** Certifier base URL (`/verify` and `/signCertificate` live under it). */
export function certifierUrl(): string {
  return required('EXPO_PUBLIC_CERTIFIER_URL', process.env.EXPO_PUBLIC_CERTIFIER_URL);
}

/** Certifier identity key (compressed public key, hex): the `certifier` of the issued certificate. */
export function certifierIdentityKey(): string {
  return required('EXPO_PUBLIC_CERTIFIER_IDENTITY_KEY', process.env.EXPO_PUBLIC_CERTIFIER_IDENTITY_KEY);
}

/** Whether this build has a certifier at all. Without one, certificates are self-signed (see src/issuer/mode.ts). */
export function certifierConfigured(): boolean {
  return Boolean(process.env.EXPO_PUBLIC_CERTIFIER_URL) && Boolean(process.env.EXPO_PUBLIC_CERTIFIER_IDENTITY_KEY);
}
