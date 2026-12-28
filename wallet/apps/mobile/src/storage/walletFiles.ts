import { Directory, File, Paths } from 'expo-file-system';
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
  const re = new RegExp(`^assert-wallet-${chain}(-[0-9a-f]{16})?\\.db(\\.migrating)?(-wal|-shm|-journal)?$`);
  return names.filter((n) => re.test(n));
}

export function hasDatabaseFile(name: string, deps: WalletFileDeps = nativeDeps()): boolean {
  return deps.list().includes(name);
}

export function hasWalletDatabase(chain: Chain, deps: WalletFileDeps = nativeDeps()): boolean {
  return walletDatabaseFiles(chain, deps.list()).length > 0;
}

// Only a journaled creation which never reached Home may set aside its
// own file. Keep the ciphertext until explicit device deletion. Never
// rename a live database, a file with sidecars or a different wallet.
export function onlySetupFile(chain: Chain, name: string) {
  const files = walletDatabaseFiles(chain, nativeDeps().list());
  return files.length === 1 && files[0] === name;
}

export async function preserveUnusedFile(chain: Chain, name: string, id: string) {
  if (!onlySetupFile(chain, name) || !/^[a-f0-9]{16}$/.test(id)) throw new Error('Review the saved files.');
  const dir = new Directory('file://' + SQLite.defaultDatabaseDirectory.replace(/^file:\/\//, ''));
  const target = new File(dir, `assert-unused-${chain}-${id}.db`);
  if (target.exists) throw new Error('Setup files conflict.');
  await new File(dir, name).move(target, { overwrite: false });
}

/** Delete everything: removes all of the above, so no wallet's data (or WAL to replay) stays behind. */
export async function deleteWalletDatabases(chain: Chain, deps: WalletFileDeps = nativeDeps()): Promise<void> {
  const names = deps.list();
  for (const name of walletDatabaseFiles(chain, names)) await deps.remove(name);
  for (const name of names) {
    if (new RegExp('^assert-unused-' + chain + '-[a-f0-9]{16}[.]db$').test(name)) await deps.remove(name);
  }
}

export async function cleanupRecoveryFiles() {
  const deps = nativeDeps();
  for (const name of deps.list()) {
    if (/^assert-(?:preview|setup)-[a-f0-9]{16}\.db(-wal|-shm|-journal)?$/.test(name)) await deps.remove(name);
  }
  for (const entry of Paths.cache.list()) {
    if (entry instanceof Directory && /^assert-verify-[0-9a-f]{16}$/.test(entry.name)) entry.delete();
  }
}
