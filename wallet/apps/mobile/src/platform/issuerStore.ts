import * as SecureStore from 'expo-secure-store';
import { certifierConfigured, certifierUrl } from '@/config';
import { checkCertifierHealth, effectiveIssuer, parseIssuerMode, type IssuerMode } from '@/issuer/mode';
import { loadStorageChoice } from '@/platform/storageStore';

// The Settings > Testing choice. Not a secret; stored beside the wallet state.
const KEY = 'assert.issuerMode';

export async function loadIssuerMode(): Promise<IssuerMode> {
  return parseIssuerMode(await SecureStore.getItemAsync(KEY).catch(() => null));
}

export function saveIssuerMode(m: IssuerMode): Promise<void> {
  return SecureStore.setItemAsync(KEY, m);
}

/**
 * The mode a new passport flow runs in. The certifier only when it was picked, this build has
 * one, the wallet is on a storage server, and the certifier answers /health now: otherwise the toggle would be locked on self-signed, so the
 * flow is too. The chip screen's text says which one it is before anything is sent.
 */
export async function currentIssuer(): Promise<IssuerMode> {
  const remote = (await loadStorageChoice()).kind === 'remote';
  if (effectiveIssuer(await loadIssuerMode(), certifierConfigured(), remote) === 'self') return 'self';
  return (await checkCertifierHealth(certifierUrl())) ? 'certifier' : 'self';
}
