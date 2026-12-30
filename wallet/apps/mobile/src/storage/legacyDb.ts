import { hasWalletSchema, recordsHaveOwner } from './recordOwners';
import { Directory, File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import type { Chain } from '../config';
import { generateKekId } from '../secrets/envelope';
import { localDatabaseName } from './local';

type Db = {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: unknown[]): Promise<unknown>;
  getAllAsync<T>(sql: string): Promise<T[]>;
  getFirstAsync<T>(sql: string, params?: unknown[]): Promise<T | null>;
  closeAsync(): Promise<void>;
};
export type LegacyDbDeps = {
  exists(name: string): boolean;
  /** Absolute file path, for ATTACH. */
  path(name: string): string;
  open(name: string): Promise<Db>;
  move(from: string, to: string): Promise<void>;
  remove(name: string): Promise<void>;
};

function nativeDeps(): LegacyDbDeps {
  const dir = SQLite.defaultDatabaseDirectory.replace(/^file:\/\//, '').replace(/\/+$/, '');
  const path = (name: string) => `${dir}/${name}`;
  return {
    path,
    exists: (name) => new File(`file://${path(name)}`).exists,
    open: (name) => SQLite.openDatabaseAsync(name) as unknown as Promise<Db>,
    move: (from, to) => new File('file://' + path(from)).move(new File('file://' + path(to)), { overwrite: false }),
    remove: (name) => SQLite.deleteDatabaseAsync(name),
  };
}

// Compare record counts for every application table, including certificates,
// fields and transaction history. Never load the record contents into JS.
async function inventory(db: Db) {
  const tables = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT GLOB 'sqlite_*' AND name NOT GLOB 'assert_*' ORDER BY name"
  );
  const counts: [string, number][] = [];
  for (const { name } of tables) {
    const row = await db.getFirstAsync<{ n: number }>(`SELECT count(*) AS n FROM "${name.replaceAll('"', '""')}"`);
    if (!row || !Number.isSafeInteger(row.n)) throw new FilesUnreadable();
    counts.push([name, row.n]);
  }
  if (!counts.some(([table, n]) => table === 'users' && n > 0)) throw new Error('Cannot verify the wallet database copy.');
  return JSON.stringify(counts);
}

// A ready token in both databases proves that a rename completed even if
// the process died before acknowledging it in the legacy database.
export class DatabaseConflict extends Error {
  constructor() {
    super('Two wallet databases need to be checked. Both copies have been kept.');
    this.name = 'DatabaseConflict';
  }
}

async function token(db: Db, identity: string) {
  return (await db.getFirstAsync<{ token: string }>(
    'SELECT token FROM assert_export_ready WHERE identityKey = ?', [identity]
  ))?.token;
}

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

  const temp = newName + '.migrating';
  const db = await deps.open(old);
  let removeSource = false;
  try {
    if (!await db.getFirstAsync('PRAGMA cipher_version')) throw new Error('SQLCipher is unavailable.');
    if (!await db.getFirstAsync("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'users'")) {
      if (await db.getFirstAsync("SELECT 1 FROM sqlite_master WHERE type='table' AND name NOT GLOB 'sqlite_*' LIMIT 1")) {
        throw new FilesUnreadable();
      }
      return 'none';
    }
    if (!await db.getFirstAsync('SELECT 1 AS x FROM users WHERE identityKey = ?', [identityKey])) {
      if (!await db.getFirstAsync('SELECT 1 FROM users LIMIT 1') ||
          await db.getFirstAsync('SELECT 1 FROM settings WHERE storageIdentityKey = ?', [identityKey])) throw new FilesUnreadable();
      return 'none';
    }
    const hasTable = (table: string) => db.getFirstAsync("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", [table]);
    if (await hasTable('assert_migrated') &&
        await db.getFirstAsync('SELECT 1 AS x FROM assert_migrated WHERE identityKey = ?', [identityKey])) return 'none';
    if (deps.exists(newName) && !await hasTable('assert_export_ready')) throw new DatabaseConflict();
    // A chain-wide export would also copy other holders' records.
    const expected = await inventory(db);
    if ((await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM users'))?.n !== 1) throw new DatabaseConflict();
    await checkOwner(db, identityKey, chain);
    await db.execAsync('CREATE TABLE IF NOT EXISTS assert_export_ready (identityKey TEXT PRIMARY KEY, token TEXT NOT NULL)');
    let ready = await token(db, identityKey);
    const verify = async (name: string) => {
      if (!ready || !deps.exists(name)) throw new DatabaseConflict();
      const check = await deps.open(name);
      try {
        await check.execAsync(`PRAGMA key = "x'${keyHex}'"`);
        if (await token(check, identityKey) !== ready) throw new DatabaseConflict();
        if (await inventory(check) !== expected ||
            !await check.getFirstAsync('SELECT 1 AS x FROM users WHERE identityKey = ?', [identityKey])) {
          throw new Error('Could not verify the encrypted copy. The original is kept.');
        }
        await checkOwner(check, identityKey, chain);
      } finally {
        await check.closeAsync();
      }
    };
    if (!deps.exists(newName)) {
      if (['-wal', '-journal', '-shm'].some(suffix => deps.exists(newName + suffix))) throw new DatabaseConflict();
      if (deps.exists(temp)) await deps.remove(temp);
      ready = generateKekId();
      await db.runAsync('INSERT OR REPLACE INTO assert_export_ready VALUES (?, ?)', [identityKey, ready]);
      const path = deps.path(temp).replaceAll("'", "''");
      await db.execAsync(`ATTACH DATABASE '${path}' AS enc KEY "x'${keyHex}'"`);
      await db.execAsync("SELECT sqlcipher_export('enc')");
      await db.execAsync('DETACH DATABASE enc');
      await verify(temp);
      if (deps.exists(newName) || deps.exists(temp + '-wal') || deps.exists(temp + '-journal')) throw new DatabaseConflict();
      await deps.move(temp, newName);
    }
    await verify(newName);
    // A matching token proves origin, not freshness after a lost rename
    // acknowledgement. Compare both directions in one SQLite snapshot.
    const path = deps.path(newName).replaceAll("'", "''");
    await db.execAsync(`ATTACH DATABASE '${path}' AS saved KEY "x'${keyHex}'"`);
    await db.execAsync('BEGIN IMMEDIATE');
    try {
      if (await inventory(db) !== expected) throw new DatabaseConflict();
      for (const [table] of JSON.parse(expected) as [string, number][]) {
        const name = '"' + table.replaceAll('"', '""') + '"';
        // Include rowid so equal rows with different multiplicities cannot disappear.
        const source = 'SELECT rowid, * FROM main.' + name;
        const copy = 'SELECT rowid, * FROM saved.' + name;
        if (await db.getFirstAsync(`SELECT 1 WHERE EXISTS (${source} EXCEPT ${copy})
            OR EXISTS (${copy} EXCEPT ${source})`)) throw new DatabaseConflict();
      }
      await db.execAsync('COMMIT');
      removeSource = true;
    } catch (error) {
      await db.execAsync('ROLLBACK');
      throw error;
    }
  } finally {
    await db.closeAsync();
  }
  if (removeSource) await deps.remove(old);
  return 'migrated';
}

async function checkOwner(db: Db, identity: string, network: Chain) {
  const tables = await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'");
  if (!hasWalletSchema(new Set(tables.map(t => t.name)))) throw new FilesUnreadable();
  const check = await db.getFirstAsync<{ quick_check: string }>('PRAGMA quick_check');
  const rows = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM settings');
  if (check?.quick_check !== 'ok' || rows?.n !== 1) throw new FilesUnreadable();
  const saved = await db.getFirstAsync<{ storageIdentityKey: string; chain: string }>(
    'SELECT storageIdentityKey, chain FROM settings LIMIT 1'
  );
  if (saved?.chain !== network || saved.storageIdentityKey !== identity) throw new FileMismatch();
  if (!await db.getFirstAsync("SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'") ||
      (await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM users'))?.n !== 1 ||
      await db.getFirstAsync('SELECT 1 FROM users WHERE identityKey IS NOT ? LIMIT 1', [identity]) ||
      await db.getFirstAsync('PRAGMA foreign_key_check') || !await recordsHaveOwner(db)) throw new FilesUnreadable();
}

/** Verify an existing destination before selecting its key. Never initialize,
 * migrate or delete a database just to check the recovery phrase. */
export async function inspectDestination(
  name: string, keyHex: string, identity: string, network: Chain, deps?: LegacyDbDeps, snapshot = false
): Promise<boolean> {
  if (!deps) {
    const source = nativeDeps();
    if (!source.exists(name)) return false;
    return previewStorage(name, copy => inspectDestination(copy, keyHex, identity, network, source, true));
  }
  if (!deps.exists(name)) return false;
  if (!/^[0-9a-f]{64}$/.test(keyHex)) throw new Error('Invalid database key.');
  const db = await deps.open(name);
  try {
    await db.execAsync(`PRAGMA key = "x'${keyHex}'"`);
    if (!(await db.getFirstAsync('PRAGMA cipher_version'))) throw new Error('Encrypted storage is unavailable.');
    if (snapshot) await db.execAsync('PRAGMA query_only = ON');
    await checkOwner(db, identity, network);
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

// Use the provider's normal directory so secondary transaction connections
// open the same disposable database. No live wallet is allowed during a copy.
export async function previewStorage<T>(name: string, verify: (copy: string) => Promise<T>) {
  const deps = nativeDeps();
  const copy = 'assert-preview-' + generateKekId() + '.db';
  const suffixes = ['', '-wal', '-journal', '-shm'];
  if (suffixes.some(s => deps.exists(copy + s)) || deps.exists(name + '-journal') ||
      (!deps.exists(name) && suffixes.some(s => deps.exists(name + s)))) throw new FilesUnreadable();
  try {
    for (const suffix of ['', '-wal']) {
      const file = new File('file://' + deps.path(name + suffix));
      if (file.exists) await file.copy(new File('file://' + deps.path(copy + suffix)));
    }
    return await verify(copy);
  } finally {
    for (const suffix of suffixes) {
      const file = new File('file://' + deps.path(copy + suffix));
      if (file.exists) file.delete();
    }
  }
}


// Build a first database away from its final path. Only scratch files tied to
// this operation may be rebuilt. A stranded destination is never overwritten.
export async function initializeDestination(
  name: string, id: string, key: string, identity: string, network: Chain,
  initialize: (copy: string) => Promise<void>, deps: LegacyDbDeps = nativeDeps()
) {
  if (!/^[a-f0-9]{16}$/.test(id)) throw new FilesUnreadable();
  const scratch = 'assert-setup-' + id + '.db';
  const suffixes = ['', '-wal', '-journal', '-shm'];
  const occupied = () => suffixes.some(s => deps.exists(name + s));
  if (occupied()) throw new DatabaseConflict();
  if (deps.exists(scratch)) await deps.remove(scratch);
  if (suffixes.some(s => deps.exists(scratch + s))) throw new FilesUnreadable();
  await initialize(scratch);
  if (!await inspectDestination(scratch, key, identity, network, deps) ||
      suffixes.slice(1).some(s => deps.exists(scratch + s))) throw new FilesUnreadable();
  if (occupied()) throw new DatabaseConflict();
  await deps.move(scratch, name);
  if (!await inspectDestination(name, key, identity, network, deps)) throw new FilesUnreadable();
}
