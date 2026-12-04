import { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import type { Chain } from '../config';
import { localDatabaseName } from './local';

type Db = {
  execAsync(sql: string): Promise<void>;
  getFirstAsync<T>(sql: string, params?: unknown[]): Promise<T | null>;
  closeAsync(): Promise<void>;
};
export type LegacyDbDeps = {
  exists(name: string): boolean;
  /** Absolute file path, for ATTACH. */
  path(name: string): string;
  open(name: string): Promise<Db>;
  remove(name: string): Promise<void>;
};

function nativeDeps(): LegacyDbDeps {
  const dir = SQLite.defaultDatabaseDirectory.replace(/^file:\/\//, '').replace(/\/+$/, '');
  const path = (name: string) => `${dir}/${name}`;
  return {
    path,
    exists: (name) => new File(`file://${path(name)}`).exists,
    open: (name) => SQLite.openDatabaseAsync(name) as unknown as Promise<Db>,
    remove: (name) => SQLite.deleteDatabaseAsync(name),
  };
}

async function usersCount(db: Db): Promise<number> {
  return (await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM users'))?.n ?? -1;
}

/**
 * Moves the plain per-chain database from before encryption into this wallet's SQLCipher file
 * (sqlcipher_export), then deletes the plain one. Only when the plain file holds this wallet's
 * user (it was shared by every wallet on the chain: another wallet's data stays put for its own
 * restore), only on a SQLCipher build, and only after the encrypted copy, opened the way the app
 * opens it, reads back the same users. Idempotent: a half-written encrypted file from an
 * interrupted run is removed and the export redone; the plain file goes last.
 */
export async function migrateLegacyDatabase(
  chain: Chain,
  newName: string,
  keyHex: string,
  identityKey: string,
  deps: LegacyDbDeps = nativeDeps()
): Promise<'none' | 'migrated'> {
  if (!/^[0-9a-f]{64}$/.test(keyHex)) throw new Error('keyHex must be 32 bytes of lowercase hex');
  const old = localDatabaseName(chain);
  if (!deps.exists(old)) return 'none';

  let expected: number;
  const db = await deps.open(old);
  try {
    if ((await db.getFirstAsync('PRAGMA cipher_version')) === null) throw new Error('This build has no SQLCipher; the wallet database is not moved.');
    if ((await db.getFirstAsync('SELECT 1 AS x FROM users WHERE identityKey = ?', [identityKey])) === null) return 'none';
    expected = await usersCount(db);
    if (deps.exists(newName)) await deps.remove(newName);
    await db.execAsync(`ATTACH DATABASE '${deps.path(newName)}' AS enc KEY "x'${keyHex}'"`);
    await db.execAsync("SELECT sqlcipher_export('enc')");
    await db.execAsync('DETACH DATABASE enc');
  } finally {
    await db.closeAsync();
  }

  const check = await deps.open(newName);
  let copied: number;
  try {
    await check.execAsync(`PRAGMA key = "x'${keyHex}'"`);
    copied = await usersCount(check);
  } finally {
    await check.closeAsync();
  }
  if (copied !== expected) throw new Error('The encrypted copy of the wallet database did not read back; the original is kept.');
  await deps.remove(old);
  return 'migrated';
}
