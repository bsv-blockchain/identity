import { describe, expect, it, vi } from 'vitest';
import { inspectDestination, migrateLegacyDatabase, type LegacyDbDeps } from './legacyDb';

vi.mock('expo-sqlite', () => ({}));
vi.mock('expo-file-system', () => ({}));

const KEY = 'cd'.repeat(32);
const NEW = 'assert-wallet-test-0123456789abcdef.db';

const ID = '02' + 'aa'.repeat(32);

/**
 * `owner`: whose users row the plain file holds; `others`: users rows of other wallets in it (or
 * their identity keys); `newCount`: users rows the encrypted copy reads back; `noUsers`: the file
 * has no users table.
 */
function deps(
  files: string[],
  failOn?: RegExp,
  o: { owner?: string; cipher?: boolean; newCount?: number; others?: number | string[]; noUsers?: boolean; rows?: number; integrity?: string } = {}
) {
  const sql: string[] = [];
  const migrated = new Set<string>();
  const removed: string[] = [];
  const opened: string[] = [];
  let closed = 0;
  const others = typeof o.others === 'number' ? Array.from({ length: o.others }, (_, i) => `03${i}`) : (o.others ?? []);
  const users = [o.owner ?? ID, ...others];
  const d: LegacyDbDeps = {
    exists: (n) => files.includes(n) && !removed.includes(n),
    path: (n) => `/data/SQLite/${n}`,
    open: async (n) => {
      opened.push(n);
      const isNew = n !== 'assert-wallet-test.db';
      return {
        execAsync: async (q: string) => {
          sql.push(q);
          if (failOn?.test(q)) throw new Error('export failed');
        },
        runAsync: async (q: string, params: unknown[]) => {
          sql.push(q);
          if (/INSERT/.test(q)) migrated.add(params[0] as string);
        },
        getFirstAsync: (async (q: string, params?: unknown[]) => {
          sql.push(q);
          if (/cipher_version/.test(q)) return o.cipher === false ? null : { cipher_version: '4.6' };
          if (/quick_check/.test(q)) return { quick_check: o.integrity ?? 'ok' };
          if (/count.*FROM settings/.test(q)) return { n: o.rows ?? 1 };
          if (/FROM settings/.test(q)) return { storageIdentityKey: o.owner ?? ID, chain: 'test' };
          if (/sqlite_master/.test(q)) return o.noUsers ? null : { x: 1 };
          if (/^SELECT 1 AS x FROM assert_migrated/.test(q)) return migrated.has(params?.[0] as string) ? { x: 1 } : null;
          if (/FROM users WHERE identityKey =/.test(q)) return users.includes(params?.[0] as string) ? { x: 1 } : null;
          if (/FROM users WHERE identityKey <>/.test(q)) {
            const skipMigrated = /assert_migrated/.test(q);
            return { n: users.filter((u) => u !== params?.[0] && !(skipMigrated && migrated.has(u))).length };
          }
          if (/count\(\*\)/.test(q)) return { n: isNew ? (o.newCount ?? users.length) : users.length };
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

  it("a plain file other wallets share is copied but kept for their own migration, and not copied again", async () => {
    const t = deps(['assert-wallet-test.db'], undefined, { others: 1 });
    expect(await migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).toBe('migrated');
    expect(t.removed).toEqual([]);
    const attaches = () => t.sql.filter((q) => q.startsWith('ATTACH')).length;
    expect(attaches()).toBe(1);
    // The next launch must not overwrite the encrypted file with the stale plain rows.
    expect(await migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).toBe('none');
    expect(attaches()).toBe(1);
    expect(t.removed).toEqual([]);
  });

  it('the plain file goes once the last wallet in it has moved', async () => {
    const OTHER = '03' + 'cc'.repeat(32);
    const t = deps(['assert-wallet-test.db'], undefined, { others: [OTHER] });
    expect(await migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).toBe('migrated');
    expect(t.removed).toEqual([]);
    expect(await migrateLegacyDatabase('test', 'assert-wallet-test-other.db', KEY, OTHER, t.d)).toBe('migrated');
    expect(t.removed).toEqual(['assert-wallet-test.db']);
  });

  it('a plain file with no users table (killed before its tables were made) is not an error', async () => {
    const t = deps(['assert-wallet-test.db'], undefined, { noUsers: true });
    expect(await migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).toBe('none');
    expect(t.sql.some((q) => q.startsWith('ATTACH'))).toBe(false);
  });
});

describe('inspectDestination', () => {
  it('skips missing files and only reads an existing encrypted wallet', async () => {
    const t = deps([NEW]);
    await inspectDestination('missing', KEY, ID, 'test', t.d);
    await inspectDestination(NEW, KEY, ID, 'test', t.d);
    expect(t.opened).toEqual([NEW]);
    expect(t.closed()).toBe(1);
    expect(t.removed).toEqual([]);
    expect(t.sql.every(q => /^(PRAGMA|SELECT)/.test(q))).toBe(true);
  });

  it('requires an intact snapshot with exactly one settings row', async () => {
    const good = deps([NEW]);
    await expect(inspectDestination(NEW, KEY, ID, 'test', good.d, true)).resolves.toBe(true);
    expect(good.sql).toContain('PRAGMA query_only = ON');
    for (const options of [{ rows: 0 }, { rows: 2 }, { integrity: 'damaged' }]) {
      const bad = deps([NEW], undefined, options);
      await expect(inspectDestination(NEW, KEY, ID, 'test', bad.d, true)).rejects.toMatchObject({ name: 'FilesUnreadable' });
      expect(bad.closed()).toBe(1);
      expect(bad.removed).toEqual([]);
    }
  });

  it('rejects a wrong owner, network or missing encryption', async () => {
    await expect(inspectDestination(NEW, KEY, ID, 'main', deps([NEW]).d)).rejects.toThrow();
    for (const options of [{ owner: 'other' }, { cipher: false }]) {
      const t = deps([NEW], undefined, options);
      await expect(inspectDestination(NEW, KEY, ID, 'test', t.d)).rejects.toThrow();
      expect(t.closed()).toBe(1);
      expect(t.removed).toEqual([]);
    }
  });
});
