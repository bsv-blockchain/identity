import { Hash, Utils } from '@bsv/sdk';
import type { Chain } from '../config';
import { hkdfSha256 } from './hkdf';

/**
 * The SQLCipher key for a wallet's local database: derived from the root key, so it is exactly
 * as protected as the key and the recovery phrase brings it back. Never stored.
 */
export function walletDatabaseKey(rootKeyHex: string): string {
  return Utils.toHex(hkdfSha256(Utils.toArray(rootKeyHex, 'hex') as number[], [], 'assert-wallet-db-v1', 32));
}

/**
 * The key the wallet state in the keychain (DID progress, a pending sponsor payment) is sealed
 * under: derived from the root key like the database key, so restoring the phrase brings that
 * state back. Never stored.
 */
export function walletStateKey(rootKeyHex: string): number[] {
  return hkdfSha256(Utils.toArray(rootKeyHex, 'hex') as number[], [], 'assert-wallet-state-v1', 32);
}

/** One database file per wallet key (and chain), so several wallet keys can live side by side. */
export function walletDatabaseName(chain: Chain, identityKey: string): string {
  const h = Utils.toHex(Hash.sha256(Utils.toArray(identityKey, 'utf8'))).slice(0, 16);
  return `assert-wallet-${chain}-${h}.db`;
}
