import * as SecureStore from 'expo-secure-store';
import { isIdentityKey, parseCertifier, serializeCertifier, type Certifier } from '../issuer/certifierChoice';

// The Settings > Testing certifier, and every certifier key this phone has used (so their
// certificates still list after switching). Not secrets; stored beside the wallet state.
const KEY = 'assert.certifier';
const KNOWN = 'assert.knownCertifiers';

/** The certifier set in Settings, or the build's, or none. */
export async function loadCertifier(): Promise<Certifier | null> {
  const stored = await SecureStore.getItemAsync(KEY).catch(() => null);
  return parseCertifier(stored, {
    url: process.env.EXPO_PUBLIC_CERTIFIER_URL,
    identityKey: process.env.EXPO_PUBLIC_CERTIFIER_IDENTITY_KEY,
  });
}

/** The certifier the passport flow uses; the flow only gets here in certifier mode. */
export async function requireCertifier(): Promise<Certifier> {
  const c = await loadCertifier();
  if (c === null) throw new Error('No certifier is set. Set one under Settings > Certifier.');
  return c;
}

export async function saveCertifier(c: Certifier | null): Promise<void> {
  await SecureStore.setItemAsync(KEY, serializeCertifier(c));
  if (c !== null) {
    const known = await knownCertifierKeys();
    if (!known.includes(c.identityKey)) await SecureStore.setItemAsync(KNOWN, JSON.stringify([...known, c.identityKey]));
  }
}

/** Every certifier key used on this phone, plus the current one. */
export async function knownCertifierKeys(): Promise<string[]> {
  let known: string[] = [];
  try {
    const v: unknown = JSON.parse((await SecureStore.getItemAsync(KNOWN)) ?? '[]');
    if (Array.isArray(v)) known = v.filter((k): k is string => typeof k === 'string' && isIdentityKey(k));
  } catch {
    // Unreadable: start again from the current certifier.
  }
  const current = await loadCertifier();
  return current === null || known.includes(current.identityKey) ? known : [...known, current.identityKey];
}
