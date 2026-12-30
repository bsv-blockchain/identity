import { describe, expect, it, vi } from 'vitest';
import { initializeDestination, inspectDestination, migrateLegacyDatabase, type LegacyDbDeps } from './legacyDb';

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
  o: { owner?: string; cipher?: boolean; newCount?: number; missingCertificate?: boolean; others?: number | string[]; noUsers?: boolean; rows?: number; integrity?: string } = {}
) {
  const sql: string[] = [];
  const tokens = new Map<string, string>();
  const migrated = new Set<string>();
  const removed: string[] = [];
  const opened: string[] = [];
  let closed = 0;
  const others = typeof o.others === 'number' ? Array.from({ length: o.others }, (_, i) => `03${i}`) : (o.others ?? []);
  const users = [o.owner ?? ID, ...others];
  const d: LegacyDbDeps = {
    exists: (n) => files.includes(n),
    move: async (from, to) => {
      if (files.includes(to) || !files.includes(from)) throw new Error('conflicting move');
      files.splice(files.indexOf(from), 1, to);
    },
    path: (n) => `/data/SQLite/${n}`,
    open: async (n) => {
      opened.push(n);
      const isNew = n !== 'assert-wallet-test.db';
      return {
        execAsync: async (q: string) => {
          sql.push(q);
          if (/AS enc KEY/.test(q)) files.push(q.split("'")[1]!.split('/').pop()!);
          if (failOn?.test(q)) throw new Error('export failed');
        },
        runAsync: async (q: string, params: unknown[]) => {
          sql.push(q);
          if (/INSERT.*assert_export_ready/.test(q)) tokens.set(params[0] as string, params[1] as string);
          if (/INSERT.*assert_migrated/.test(q)) migrated.add(params[0] as string);
        },
        getAllAsync: (async (q: string) => q.includes('pragma_table_info') ? [] : ['users', 'settings', 'certificates', 'certificate_fields', 'transactions', 'outputs', 'output_baskets', 'proven_txs', 'proven_tx_reqs', 'key_value_store'].map(name => ({ name }))) as never,
        getFirstAsync: (async (q: string, params?: unknown[]) => {
          sql.push(q);
          if (q.includes('FROM "certificates"')) return { n: isNew && o.missingCertificate ? 0 : 1 };
          if (/SELECT token/.test(q)) return { token: tokens.get(params?.[0] as string) };
          if (/cipher_version/.test(q)) return o.cipher === false ? null : { cipher_version: '4.6' };
          if (/quick_check/.test(q)) return { quick_check: o.integrity ?? 'ok' };
          if (/count.*FROM settings/.test(q)) return { n: o.rows ?? 1 };
          if (q.includes('SELECT 1 FROM users LIMIT')) return { x: 1 };
          if (q.includes('FROM settings WHERE storageIdentityKey')) return null;
          if (/FROM settings/.test(q)) return { storageIdentityKey: n.includes('other') ? others[0] : o.owner ?? ID, chain: 'test' };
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
    remove: async (n) => { removed.push(n); files.splice(files.indexOf(n), 1); },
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
    expect(t.sql).toContain(`ATTACH DATABASE '/data/SQLite/${NEW}.migrating' AS enc KEY "x'${KEY}'"`);
    expect(t.sql).toContain("SELECT sqlcipher_export('enc')");
    expect(t.opened).toEqual(['assert-wallet-test.db', NEW + '.migrating', NEW]);
    expect(t.closed()).toBe(3);
    expect(t.removed).toEqual(['assert-wallet-test.db']);
  });

  it('never overwrites an unacknowledged encrypted destination', async () => {
    const t = deps(['assert-wallet-test.db', NEW]);
    await expect(migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).rejects.toMatchObject({ name: 'DatabaseConflict' });
    expect(t.removed).toEqual([]);
    expect(t.sql.some(q => q.startsWith('ATTACH'))).toBe(false);
  });

  it('resumes after the rename without another export', async () => {
    const t = deps(['assert-wallet-test.db']);
    const move = t.d.move;
    t.d.move = async (a, b) => { await move(a, b); throw new Error('lost reply'); };
    await expect(migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).rejects.toThrow('lost reply');
    expect(t.removed).toEqual([]);
    expect(await migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).toBe('migrated');
    expect(t.sql.filter(q => q.includes('AS enc KEY'))).toHaveLength(1);
    expect(t.removed).toEqual(['assert-wallet-test.db']);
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

  it('checks more than the owner when a certificate is missing', async () => {
    const t = deps(['assert-wallet-test.db'], undefined, { missingCertificate: true });
    await expect(migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).rejects.toThrow('copy');
    expect(t.removed).toEqual([]);
    expect(t.d.exists(NEW)).toBe(false);
  });

  it('keeps the plain file when the encrypted copy does not read back the same', async () => {
    const t = deps(['assert-wallet-test.db'], undefined, { newCount: 0 });
    await expect(migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).rejects.toThrow(/copy/);
    expect(t.removed).not.toContain('assert-wallet-test.db');
  });

  it('keeps legacy records when their user row disappeared', async () => {
    const t = deps(['assert-wallet-test.db']);
    const open = t.d.open;
    t.d.open = async name => {
      const db = await open(name);
      const get = db.getFirstAsync;
      db.getFirstAsync = (async (q: string, params?: unknown[]) =>
        q.includes('FROM users') ? null : get(q, params)) as typeof get;
      return db;
    };
    await expect(migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).rejects.toMatchObject({ name: 'FilesUnreadable' });
    expect(t.removed).toEqual([]);
    expect(t.sql.some(q => q.startsWith('ATTACH'))).toBe(false);
  });

  it('keeps a shared legacy file intact without exporting other wallets', async () => {
    const t = deps(['assert-wallet-test.db'], undefined, { others: 1 });
    await expect(migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).rejects.toMatchObject({ name: 'DatabaseConflict' });
    expect(t.removed).toEqual([]);
    expect(t.sql.some(q => q.startsWith('ATTACH'))).toBe(false);
  });

  it('preserves both copies on a same-count change after the move', async () => {
    const t = deps(['assert-wallet-test.db']);
    const open = t.d.open;
    t.d.open = async name => {
      const db = await open(name);
      const get = db.getFirstAsync;
      db.getFirstAsync = (async (q: string, params?: unknown[]) =>
        q.includes('EXCEPT') ? { changed: 1 } : get(q, params)) as typeof get;
      return db;
    };
    await expect(migrateLegacyDatabase('test', NEW, KEY, ID, t.d)).rejects.toMatchObject({ name: 'DatabaseConflict' });
    expect(t.d.exists(NEW)).toBe(true);
    expect(t.removed).toEqual([]);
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
      const direct = deps([NEW], undefined, options);
      await expect(inspectDestination(NEW, KEY, ID, 'test', direct.d)).rejects.toMatchObject({ name: 'FilesUnreadable' });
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

it('rebuilds only interrupted setup files and never overwrites a destination or its sidecars', async () => {
  const id = 'a'.repeat(16);
  const files: string[] = [];
  const { d } = deps(files);
  const init = (build: (copy: string) => Promise<void>) =>
    initializeDestination(NEW, id, KEY, ID, 'test', build, d);
  await expect(init(async copy => {
    files.push(copy);
    throw new Error('interrupted');
  })).rejects.toThrow('interrupted');
  expect(files).toEqual(['assert-setup-' + id + '.db']);
  await init(async copy => { files.push(copy); });
  expect(files).toEqual([NEW]);
  const build = vi.fn();
  await expect(init(build)).rejects.toThrow();
  files[0] = NEW + '-wal';
  await expect(init(build)).rejects.toThrow();
  expect(build).not.toHaveBeenCalled();
  expect(files).toEqual([NEW + '-wal']);
});
