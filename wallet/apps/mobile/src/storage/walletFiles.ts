import { Directory, File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import type { Chain } from '../config';

export type WalletFileDeps = { list(): string[]; remove(name: string): Promise<void> };

function nativeDeps(): WalletFileDeps {
  const dir = `file://${SQLite.defaultDatabaseDirectory.replace(/^file:\/\//, '').replace(/\/+$/, '')}`;
  return {
    list: () => {
      const d = new Directory(dir);
      return d.exists ? d.list().map((e) => e.name) : [];
    },
    remove: async (name) => {
      const f = new File(`${dir}/${name}`);
      if (f.exists) f.delete();
    },
  };
}

/**
 * Every wallet database file of `chain` in `names`: the plain one from before encryption, this
 * wallet's and any replaced wallet's SQLCipher file, each with its -wal, -shm and -journal.
 */
export function walletDatabaseFiles(chain: Chain, names: string[]): string[] {
  const re = new RegExp(`^assert-wallet-${chain}(-[0-9a-f]{16})?\\.db(-wal|-shm|-journal)?$`);
  return names.filter((n) => re.test(n));
}

export function hasWalletDatabase(chain: Chain, deps: WalletFileDeps = nativeDeps()): boolean {
  return walletDatabaseFiles(chain, deps.list()).length > 0;
}

/** Delete everything: removes all of the above, so no wallet's data (or WAL to replay) stays behind. */
export async function deleteWalletDatabases(chain: Chain, deps: WalletFileDeps = nativeDeps()): Promise<void> {
  for (const name of walletDatabaseFiles(chain, deps.list())) await deps.remove(name);
}
