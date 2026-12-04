import { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import type { Chain } from '../config';
import { localDatabaseName } from './local';

type Db = { execAsync(sql: string): Promise<void>; closeAsync(): Promise<void> };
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
    open: (name) => SQLite.openDatabaseAsync(name),
    remove: (name) => SQLite.deleteDatabaseAsync(name),
  };
}

/**
 * Moves the plain per-chain database from before encryption into this wallet's SQLCipher file
 * (sqlcipher_export), then deletes the plain one. Idempotent: an encrypted file left half-written
 * by an interrupted run is removed and the export redone from the plain file, which is only
 * deleted after a complete export.
 */
export async function migrateLegacyDatabase(chain: Chain, newName: string, keyHex: string, deps: LegacyDbDeps = nativeDeps()): Promise<'none' | 'migrated'> {
  if (!/^[0-9a-f]{64}$/.test(keyHex)) throw new Error('keyHex must be 32 bytes of lowercase hex');
  const old = localDatabaseName(chain);
  if (!deps.exists(old)) return 'none';
  if (deps.exists(newName)) await deps.remove(newName);
  const db = await deps.open(old);
  try {
    await db.execAsync(`ATTACH DATABASE '${deps.path(newName)}' AS enc KEY "x'${keyHex}'"`);
    await db.execAsync("SELECT sqlcipher_export('enc')");
    await db.execAsync('DETACH DATABASE enc');
  } finally {
    await db.closeAsync();
  }
  await deps.remove(old);
  return 'migrated';
}
