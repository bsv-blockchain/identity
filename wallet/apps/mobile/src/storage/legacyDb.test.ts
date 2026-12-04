import { describe, expect, it, vi } from 'vitest';
import { migrateLegacyDatabase, type LegacyDbDeps } from './legacyDb';

vi.mock('expo-sqlite', () => ({}));
vi.mock('expo-file-system', () => ({}));

const KEY = 'cd'.repeat(32);
const NEW = 'assert-wallet-test-0123456789abcdef.db';

const ID = '02' + 'aa'.repeat(32);

/** `owner`: whose users row the plain file holds; `newCount`: users rows the encrypted copy reads back. */
function deps(files: string[], failOn?: RegExp, o: { owner?: string; cipher?: boolean; newCount?: number } = {}) {
  const sql: string[] = [];
  const removed: string[] = [];
  const opened: string[] = [];
  let closed = 0;
  const d: LegacyDbDeps = {
    exists: (n) => files.includes(n),
    path: (n) => `/data/SQLite/${n}`,
    open: async (n) => {
      opened.push(n);
      const isNew = n !== 'assert-wallet-test.db';
      return {
        execAsync: async (q: string) => {
          sql.push(q);
          if (failOn?.test(q)) throw new Error('export failed');
        },
        getFirstAsync: (async (q: string, params?: unknown[]) => {
          sql.push(q);
          if (/cipher_version/.test(q)) return o.cipher === false ? null : { cipher_version: '4.6' };
          if (/FROM users WHERE identityKey/.test(q)) return params?.[0] === (o.owner ?? ID) ? { x: 1 } : null;
          if (/count\(\*\)/.test(q)) return { n: isNew ? (o.newCount ?? 1) : 1 };
          return null;
        }) as never,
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
    expect(await migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).toBe('none');
    expect(t.opened).toEqual([]);
  });

  it('migrates a legacy plain database once', async () => {
    const t = deps(['assert-wallet-test.db']);
    expect(await migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).toBe('migrated');
    expect(t.sql).toContain(`ATTACH DATABASE '/data/SQLite/${NEW}' AS enc KEY "x'${KEY}'"`);
    expect(t.sql).toContain("SELECT sqlcipher_export('enc')");
    expect(t.opened).toEqual(['assert-wallet-test.db', NEW]);
    expect(t.closed()).toBe(2);
    expect(t.removed).toEqual(['assert-wallet-test.db']);
  });

  it('a partial encrypted file from an interrupted migration is redone from the legacy file', async () => {
    const t = deps(['assert-wallet-test.db', NEW]);
    expect(await migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).toBe('migrated');
    expect(t.removed).toEqual([NEW, 'assert-wallet-test.db']);
  });

  it('a failed export keeps the legacy file', async () => {
    const t = deps(['assert-wallet-test.db'], /sqlcipher_export/);
    await expect(migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).rejects.toThrow('export failed');
    expect(t.removed).not.toContain('assert-wallet-test.db');
    expect(t.closed()).toBe(1);
  });

  it("leaves a plain file holding another wallet's data alone", async () => {
    const t = deps(['assert-wallet-test.db'], undefined, { owner: '03' + 'bb'.repeat(32) });
    expect(await migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).toBe('none');
    expect(t.sql.some((q) => q.startsWith('ATTACH'))).toBe(false);
    expect(t.removed).toEqual([]);
  });

  it('refuses to migrate without SQLCipher in the build', async () => {
    const t = deps(['assert-wallet-test.db'], undefined, { cipher: false });
    await expect(migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).rejects.toThrow(/SQLCipher/);
    expect(t.removed).toEqual([]);
  });

  it('keeps the plain file when the encrypted copy does not read back the same', async () => {
    const t = deps(['assert-wallet-test.db'], undefined, { newCount: 0 });
    await expect(migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).rejects.toThrow(/copy/);
    expect(t.removed).not.toContain('assert-wallet-test.db');
  });
});
