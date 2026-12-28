import { Directory, File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import type { Chain } from '../config';
import { generateKekId } from '../secrets/envelope';
import { localDatabaseName } from './local';

type Db = {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: unknown[]): Promise<unknown>;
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
 * (sqlcipher_export). Only when the plain file holds this wallet's user, only on a SQLCipher
 * build, and only after the encrypted copy, opened the way the app opens it, reads back the same
 * users. The plain file was shared by every wallet on the chain: while it holds another wallet's
 * user that has not moved yet it stays, for that wallet's own restore, and this wallet is recorded in it as moved
 * (`assert_migrated`) so its encrypted file is never overwritten from it again. Otherwise the
 * plain file is deleted. Idempotent: a half-written encrypted file from an interrupted run is
 * removed and the export redone; the plain file, or the record, comes last. "Delete everything"
 * removes the plain file in any case.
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
  let others: number;
  const db = await deps.open(old);
  try {
    if ((await db.getFirstAsync('PRAGMA cipher_version')) === null) throw new Error('This build has no SQLCipher; the wallet database is not moved.');
    // An older build killed before it made its tables leaves a file with nothing in it.
    if ((await db.getFirstAsync("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'users'")) === null) return 'none';
    if ((await db.getFirstAsync('SELECT 1 AS x FROM users WHERE identityKey = ?', [identityKey])) === null) return 'none';
    await db.execAsync('CREATE TABLE IF NOT EXISTS assert_migrated (identityKey TEXT PRIMARY KEY)');
    if ((await db.getFirstAsync('SELECT 1 AS x FROM assert_migrated WHERE identityKey = ?', [identityKey])) !== null) return 'none';
    expected = await usersCount(db);
    // Only wallets still to move: once the last one has, the plain file goes.
    others =
      (
        await db.getFirstAsync<{ n: number }>(
          'SELECT count(*) AS n FROM users WHERE identityKey <> ? AND identityKey NOT IN (SELECT identityKey FROM assert_migrated)',
          [identityKey]
        )
      )?.n ?? 0;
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
  if (others === 0) {
    await deps.remove(old);
    return 'migrated';
  }
  const plain = await deps.open(old);
  try {
    await plain.runAsync('INSERT OR IGNORE INTO assert_migrated (identityKey) VALUES (?)', [identityKey]);
  } finally {
    await plain.closeAsync();
  }
  return 'migrated';
}

/** Verify an existing destination before selecting its key. Never initialize,
 * migrate or delete a database just to check the recovery phrase. */
export async function inspectDestination(
  name: string, keyHex: string, identity: string, network: Chain, deps: LegacyDbDeps = nativeDeps(), snapshot = false
) {
  if (!deps.exists(name)) return false;
  if (!/^[0-9a-f]{64}$/.test(keyHex)) throw new Error('Invalid database key.');
  const db = await deps.open(name);
  try {
    await db.execAsync(`PRAGMA key = "x'${keyHex}'"`);
    if (!(await db.getFirstAsync('PRAGMA cipher_version'))) throw new Error('Encrypted storage is unavailable.');
    if (snapshot) {
      await db.execAsync('PRAGMA query_only = ON');
      const check = await db.getFirstAsync<{ quick_check: string }>('PRAGMA quick_check');
      const rows = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM settings');
      if (check?.quick_check !== 'ok' || rows?.n !== 1) throw new FilesUnreadable();
    }
    const saved = await db.getFirstAsync<{ storageIdentityKey: string; chain: string }>(
      'SELECT storageIdentityKey, chain FROM settings LIMIT 1'
    );
    if (saved?.chain !== network || saved.storageIdentityKey !== identity) {
      throw new FileMismatch();
    }
    return true;
  } finally {
    await db.closeAsync();
  }
}

export class FileMismatch extends Error {
  constructor() {
    super('These records belong to another wallet or network.');
    this.name = 'FileMismatch';
  }
}

export class FilesUnreadable extends Error {
  constructor() {
    super('Could not verify the saved wallet files.');
    this.name = 'FilesUnreadable';
  }
}

// Only run with no live wallet. SQLite may update sidecars even on SELECT.
// Let it recover WAL on a private scratch copy, never the incoming files.
export async function inspectTransferredFiles(name: string, key: string, identity: string, network: Chain) {
  const source = nativeDeps();
  const scratch = new Directory(Paths.cache, 'assert-verify-' + generateKekId());
  try {
    if (!source.exists(name) || source.exists(localDatabaseName(network)) || source.exists(name + '-journal')) {
      throw new FilesUnreadable();
    }
    // The coordinator serializes probes. A kill may leave a previous
    // encrypted scratch copy behind, safe to remove on the next probe.
    for (const entry of Paths.cache.list()) {
      if (entry instanceof Directory && /^assert-verify-[0-9a-f]{16}$/.test(entry.name)) entry.delete();
    }
    scratch.create();
    for (const suffix of ['', '-wal']) {
      const file = new File('file://' + source.path(name + suffix));
      if (file.exists) await file.copy(new File(scratch, name + suffix));
    }
    const deps: LegacyDbDeps = {
      ...source,
      exists: file => new File(scratch, file).exists,
      open: file => SQLite.openDatabaseAsync(file, { useNewConnection: true }, scratch.uri) as unknown as Promise<Db>,
    };
    if (!await inspectDestination(name, key, identity, network, deps, true)) throw new FilesUnreadable();
  } catch (error) {
    if (error instanceof FileMismatch) throw error;
    throw new FilesUnreadable();
  } finally {
    if (scratch.exists) scratch.delete();
  }
}
