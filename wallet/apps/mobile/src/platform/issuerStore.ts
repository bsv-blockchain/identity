import * as SecureStore from 'expo-secure-store';
import { checkCertifierHealth, effectiveIssuer, parseIssuerMode, type IssuerMode } from '@/issuer/mode';
import { loadCertifier } from '@/platform/certifierStore';

// The Settings > Testing choice. Not a secret; stored beside the wallet state.
const KEY = 'assert.issuerMode';

export async function loadIssuerMode(): Promise<IssuerMode> {
  return parseIssuerMode(await SecureStore.getItemAsync(KEY).catch(() => null));
}

export function saveIssuerMode(m: IssuerMode): Promise<void> {
  return SecureStore.setItemAsync(KEY, m);
}

/**
 * The mode a new passport flow runs in. The certifier only when it was picked, one is set, and
 * it answers /health now: otherwise the toggle would be locked on self-signed, so the flow is too.
 * The chip screen's text says which one it is before anything is sent.
 */
export async function currentIssuer(): Promise<IssuerMode> {
  const certifier = await loadCertifier();
  if (certifier === null || effectiveIssuer(await loadIssuerMode(), true) === 'self') return 'self';
  return (await checkCertifierHealth(certifier.url)) ? 'certifier' : 'self';
}
