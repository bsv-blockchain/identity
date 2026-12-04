import { describe, expect, it, vi } from 'vitest';
import { migrateLegacyDatabase, type LegacyDbDeps } from './legacyDb';

vi.mock('expo-sqlite', () => ({}));
vi.mock('expo-file-system', () => ({}));

const KEY = 'cd'.repeat(32);
const NEW = 'assert-wallet-test-0123456789abcdef.db';

function deps(files: string[], failOn?: RegExp) {
  const sql: string[] = [];
  const removed: string[] = [];
  const opened: string[] = [];
  let closed = 0;
  const d: LegacyDbDeps = {
    exists: (n) => files.includes(n),
    path: (n) => `/data/SQLite/${n}`,
    open: async (n) => {
      opened.push(n);
      return {
        execAsync: async (q: string) => {
          sql.push(q);
          if (failOn?.test(q)) throw new Error('export failed');
        },
        closeAsync: async () => void closed++,
      };
    },
    remove: async (n) => void removed.push(n),
  };
  return { d, sql, removed, opened, closed: () => closed };
}

describe('migrateLegacyDatabase', () => {
  it("no legacy file: 'none', nothing opened", async () => {
    const t = deps([]);
    expect(await migrateLegacyDatabase('test', NEW, KEY, t.d)).toBe('none');
    expect(t.opened).toEqual([]);
  });

  it('migrates a legacy plain database once', async () => {
    const t = deps(['assert-wallet-test.db']);
    expect(await migrateLegacyDatabase('test', NEW, KEY, t.d)).toBe('migrated');
    expect(t.opened).toEqual(['assert-wallet-test.db']);
    expect(t.sql).toEqual([
      `ATTACH DATABASE '/data/SQLite/${NEW}' AS enc KEY "x'${KEY}'"`,
      "SELECT sqlcipher_export('enc')",
      'DETACH DATABASE enc',
    ]);
    expect(t.closed()).toBe(1);
    expect(t.removed).toEqual(['assert-wallet-test.db']);
  });

  it('a partial encrypted file from an interrupted migration is redone from the legacy file', async () => {
    const t = deps(['assert-wallet-test.db', NEW]);
    expect(await migrateLegacyDatabase('test', NEW, KEY, t.d)).toBe('migrated');
    expect(t.removed).toEqual([NEW, 'assert-wallet-test.db']);
  });

  it('a failed export keeps the legacy file', async () => {
    const t = deps(['assert-wallet-test.db'], /sqlcipher_export/);
    await expect(migrateLegacyDatabase('test', NEW, KEY, t.d)).rejects.toThrow('export failed');
    expect(t.removed).not.toContain('assert-wallet-test.db');
    expect(t.closed()).toBe(1);
  });
});
