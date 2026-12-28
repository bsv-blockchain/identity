import { StorageProvider, type Services } from '@bsv/wallet-toolbox-mobile';
import type { Chain } from '../config';
import { walletDatabaseName } from '../secrets/dbKey';
import { StorageExpoSQLite, type StorageExpoSQLiteOptions } from './sqlite/StorageExpoSQLite';

/** The one plain database per chain from before encryption; only opened to migrate it (./legacyDb.ts). */
export function localDatabaseName(chain: Chain): string {
  return `assert-wallet-${chain}.db`;
}

/**
 * The wallet's storage on this phone: an SQLCipher database per wallet key, keyed with
 * `dbKeyHex` (derived from the root key, src/secrets/dbKey.ts), migrated and ready for
 * WalletStorageManager. `make` is for tests, which swap the native connection for node:sqlite.
 */
export async function openLocalStorage(
  chain: Chain,
  identityKey: string,
  services: Services,
  dbKeyHex: string,
  make: (o: StorageExpoSQLiteOptions) => StorageExpoSQLite = (o) => new StorageExpoSQLite(o),
  verifyOwner = true,
  databaseName = walletDatabaseName(chain, identityKey),
  requireRegistered = false
): Promise<StorageExpoSQLite> {
  const storage = make({
    ...StorageProvider.createStorageBaseOptions(chain),
    identityKey,
    databaseName,
    encryptionKeyHex: dbKeyHex,
  });
  storage.setServices(services);
  try {
    await storage.migrate('Assert', identityKey, verifyOwner, requireRegistered);
    await storage.makeAvailable();
    return storage;
  } catch (error) {
    await storage.destroy();
    throw error;
  }
}
