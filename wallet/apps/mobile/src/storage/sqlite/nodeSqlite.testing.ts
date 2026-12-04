import type { SQLiteDatabase } from 'expo-sqlite';

// The slice of node:sqlite used here, typed locally: the app's tsconfig has no Node types.
type SQLInputValue = null | number | bigint | string | Uint8Array;
type StatementSync = {
  all(...p: SQLInputValue[]): unknown[];
  get(...p: SQLInputValue[]): unknown;
  run(...p: SQLInputValue[]): { lastInsertRowid: number | bigint; changes: number | bigint };
};
type DatabaseSyncInstance = { exec(sql: string): void; prepare(sql: string): StatementSync; close(): void };

// Not imported: vitest 2's Vite does not list node:sqlite as a built-in and tries to bundle it.
const { DatabaseSync } = (process as unknown as { getBuiltinModule(id: string): unknown }).getBuiltinModule('node:sqlite') as {
  DatabaseSync: new (path: string) => DatabaseSyncInstance;
};

type Params = SQLInputValue[] | undefined;

function bind(params: unknown): SQLInputValue[] {
  if (params === undefined) return [];
  return (Array.isArray(params) ? params : [params]) as SQLInputValue[];
}

/**
 * Tests only: the part of expo-sqlite's SQLiteDatabase that StorageExpoSQLite uses, over Node's
 * built-in node:sqlite, so the storage runs its real SQL without a phone. The transaction runs
 * on the same connection (expo-sqlite opens a second one; one in-memory database cannot).
 */
/**
 * `sqlcipher`: answer `PRAGMA cipher_version` as a SQLCipher build would (default), so the
 * storage's build check passes; node:sqlite itself has no SQLCipher and ignores `PRAGMA key`.
 */
export function nodeSqliteDatabase(opts: { sqlcipher?: boolean } = {}): SQLiteDatabase {
  const raw = new DatabaseSync(':memory:');
  const sqlcipher = opts.sqlcipher ?? true;
  const db = {
    async execAsync(sql: string) {
      raw.exec(sql);
    },
    async getAllAsync(sql: string, params?: Params) {
      return raw.prepare(sql).all(...bind(params));
    },
    async getFirstAsync(sql: string, params?: Params) {
      if (/^\s*PRAGMA cipher_version\s*$/i.test(sql)) return sqlcipher ? { cipher_version: '4.6.1 (node:sqlite stand-in)' } : null;
      return raw.prepare(sql).get(...bind(params)) ?? null;
    },
    async runAsync(sql: string, params?: Params) {
      const r = raw.prepare(sql).run(...bind(params));
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    async withExclusiveTransactionAsync(scope: (txn: unknown) => Promise<void>) {
      raw.exec('BEGIN');
      try {
        await scope(db);
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
    async closeAsync() {
      raw.close();
    },
  };
  return db as unknown as SQLiteDatabase;
}
