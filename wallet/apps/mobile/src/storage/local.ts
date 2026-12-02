import { StorageProvider, type Services } from '@bsv/wallet-toolbox-mobile';
import type { Chain } from '../config';
import { StorageExpoSQLite, type StorageExpoSQLiteOptions } from './sqlite/StorageExpoSQLite';

/** One database per chain. Wallets with different keys share it; every row is scoped to its user. */
export function localDatabaseName(chain: Chain): string {
  return `assert-wallet-${chain}.db`;
}

/**
 * The wallet's storage on this phone (SQLite), migrated and ready for WalletStorageManager.
 * `make` is for tests, which swap the native connection for node:sqlite.
 */
export async function openLocalStorage(
  chain: Chain,
  identityKey: string,
  services: Services,
  make: (o: StorageExpoSQLiteOptions) => StorageExpoSQLite = (o) => new StorageExpoSQLite(o)
): Promise<StorageExpoSQLite> {
  const storage = make({
    ...StorageProvider.createStorageBaseOptions(chain),
    identityKey,
    databaseName: localDatabaseName(chain),
  });
  storage.setServices(services);
  await storage.migrate('Assert', identityKey);
  await storage.makeAvailable();
  return storage;
}
