import { PrivateKey, ProtoWallet, type WalletInterface } from '@bsv/sdk';
import { nodeSqliteDatabase } from '../storage/sqlite/nodeSqlite.testing';
import { rootKeyToPhrase } from 'identity-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { walletDatabaseKey, walletDatabaseName } from '../secrets/dbKey';

const h = vi.hoisted(() => ({
  hasWalletDatabase: vi.fn(),
  files: new Set<string>(),
  db: null as import('expo-sqlite').SQLiteDatabase | null,
  inspectDestination: vi.fn(),
  probe: vi.fn(),
  preview: vi.fn(),
  failRead: '',
  failWrite: '',
  afterWrite: '',
  store: new Map<string, string>(),
  native: new Map<string, string>(),
  level: 'protected' as 'protected' | 'degraded' | 'none',
  calls: [] as string[],
  stuck: new Map<string, number>(),
  getSecret: vi.fn(),
  putSecret: vi.fn(),
  authenticateAsync: vi.fn(),
  monitor: [] as string[],
  creation: vi.fn(),
  openLocalStorage: vi.fn(),
  destroy: vi.fn(),
  deleteDatabaseAsync: vi.fn(),
  migrateLegacyDatabase: vi.fn(),
  builds: 0,
}));

vi.mock('expo-secure-store', () => ({
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 'passcode',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afu',
  getItemAsync: async (k: string) => {
    if (k === h.failRead) throw new Error('injected read failure');
    return h.store.get(k) ?? null;
  },
  setItemAsync: async (k: string, v: string) => {
    if (k === h.failWrite) throw new Error('injected write failure');
    h.store.set(k, v);
    if (k === h.afterWrite) throw new Error('lost acknowledgement');
  },
  deleteItemAsync: async (k: string) => {
    h.calls.push(`delete ${k}`);
    const n = h.stuck.get(k) ?? 0;
    if (n > 0) h.stuck.set(k, n - 1);
    else h.store.delete(k);
  },
}));

vi.mock('expo-local-authentication', () => ({ authenticateAsync: h.authenticateAsync }));

vi.mock('../../modules/assert-keystore', () => ({
  recoveryDirectory: async () => '/local',
  capability: async () => h.level,
  putSecret: h.putSecret,
  getSecret: h.getSecret,
  deleteSecret: async (a: string) => {
    h.calls.push('delete kek');
    h.native.delete(a);
  },
}));

vi.mock('@bsv/wallet-toolbox-mobile', () => {
  class WalletStorageManager {
    constructor(public identityKey: string) {}
    async addWalletStorageProvider() {}
  }
  class WalletSigner {}
  class Services {}
  class Wallet {
    constructor() {
      h.builds++;
    }
  }
  return { Wallet, WalletSigner, WalletStorageManager, Services };
});

vi.mock('./monitor', () => ({
  createWalletMonitor: (_c: string, storage: unknown) => ({ storage }),
  startMonitor: () => void h.monitor.push('start'),
  stopMonitor: async () => void h.monitor.push('stop'),
}));

vi.mock('../storage/local', () => ({
  localDatabaseName: (chain: string) => `assert-wallet-${chain}.db`,
  openLocalStorage: (...args: unknown[]) => args[6] === 'preview' ? h.preview(...args) : args[6] === 'creation' ? h.creation(...args) : h.openLocalStorage(...args),
}));

vi.mock('../storage/legacyDb', () => ({
  FileMismatch: class extends Error { name = 'FileMismatch'; },
  initializeDestination: async (_name: string, _id: string, _key: string, _owner: string, _network: string,
    verify: (copy: string) => Promise<void>) => {
      await verify(JSON.parse(h.store.get('assert.vault.candidate') ?? '{}').purpose === 'create' ? 'creation' : 'setup');
      h.files.add(_name);
    },
  previewStorage: async (_: string, verify: (copy: string) => Promise<void>) => verify('preview'),
  inspectTransferredFiles: h.probe, inspectDestination: h.inspectDestination, migrateLegacyDatabase: h.migrateLegacyDatabase }));

vi.mock('../storage/walletFiles', () => ({
  cleanupRecoveryFiles: vi.fn(),
  hasDatabaseFile: (name: string) => h.files.has(name),
  hasWalletDatabase: h.hasWalletDatabase,
  onlySetupFile: (_network: string, name: string) => h.files.size === 1 && h.files.has(name),
  preserveUnusedFile: async (_network: string, name: string) => { h.files.delete(name); },
  deleteWalletDatabases: async (chain: string) => { h.files.clear(); h.calls.push(`delete dbs ${chain}`); },
}));

vi.mock('../identity/portrait', () => ({
  deletePortrait: async () => void h.calls.push('delete portrait'),
}));

vi.mock('../face/faceCheckStore', () => ({
  deleteFaceCheck: async () => void h.calls.push('delete face check'),
}));

vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => h.db,
  deleteDatabaseAsync: async (name: string) => {
    h.calls.push(`delete db ${name}`);
    return h.deleteDatabaseAsync(name);
  },
}));

const LEGACY_KEY = 'assert.rootKey';
const STORAGE = 'assert.walletStorage';
const MARKER = 'assert.rootKeyPresent';
const CONFIRMED = 'assert.backupConfirmed';
const SENTINEL = 'assert.vault';

const identityOf = (root: string) => new PrivateKey(root, 'hex').toPublicKey().toString();

async function fresh() {
  vi.resetModules();
  return import('./wallet');
}

/** The root key a fresh process unlocks: proves what the vault holds. */
async function vaultRoot(): Promise<string> {
  vi.resetModules();
  const v = await import('./keyVault');
  return v.unlock('test');
}

beforeEach(() => {
  vi.stubEnv('EXPO_PUBLIC_ENABLE_WALLET_REPLACEMENT', '1');
  h.db = nodeSqliteDatabase();
  h.inspectDestination.mockReset().mockImplementation(async (name: string) => h.files.has(name));
  h.creation.mockReset().mockResolvedValue({ destroy: vi.fn() });
  h.preview.mockReset().mockResolvedValue({ destroy: vi.fn() });
  h.probe.mockReset().mockRejectedValue(new Error('unverified files'));
  h.hasWalletDatabase.mockReset().mockReturnValue(false);
  h.failRead = h.failWrite = h.afterWrite = '';
  h.store.clear();
  h.files.clear();
  h.native.clear();
  h.level = 'protected';
  h.calls = [];
  h.stuck.clear();
  h.builds = 0;
  (globalThis as { __DEV__?: boolean }).__DEV__ = false;
  h.putSecret.mockReset().mockImplementation(async (a: string, hex: string) => void h.native.set(a, hex));
  h.getSecret.mockReset().mockImplementation(async (a: string) => h.native.get(a) ?? null);
  h.authenticateAsync.mockReset().mockResolvedValue({ success: true });
  h.destroy.mockReset().mockImplementation(async () => void h.monitor.push('close db'));
  h.openLocalStorage.mockReset().mockImplementation(async () => {
    const kv = new Map<string, string>();
    return { destroy: h.destroy, hasDidActions: async () => false,
      didHistory: async () => null, issuanceReceipts: async () => [], findCertificates: async () => [],
      getKeyValue: async (k: string) => kv.get(k), setKeyValue: async (k: string, v: string) => kv.set(k, v) };
  });
  h.deleteDatabaseAsync.mockReset().mockResolvedValue(undefined);
  h.migrateLegacyDatabase.mockReset().mockResolvedValue('none');
  h.monitor = [];
  delete process.env.EXPO_PUBLIC_CHAIN;
});

describe('wallet root key', () => {
  it('create provisions a sealed key and sets the marker to the identity key', async () => {
    const w = await fresh();
    const { isNew } = await w.loadOrCreateWallet();
    expect(isNew).toBe(true);
    expect(h.putSecret).toHaveBeenCalledWith(expect.stringMatching(/^assert\.kek\./), expect.any(String), 'protected', expect.any(String));
    expect(h.store.has(LEGACY_KEY)).toBe(false);
    const root = await vaultRoot();
    expect(h.store.get(MARKER)).toBe(identityOf(root));
    for (const v of h.store.values()) expect(v).not.toContain(root);
  });

  it('cancelled unlock creates nothing and can be retried', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    const root = await vaultRoot();
    const w = await fresh();
    h.getSecret.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'cancelled' }));
    await expect(w.loadWallet()).rejects.toThrow('Unlock was cancelled or did not succeed.');
    expect(h.putSecret).toHaveBeenCalledTimes(1);
    await w.loadWallet();
    expect(h.store.get(MARKER)).toBe(identityOf(root));
  });

  it('unreadable envelope throws WalletKeyUnreadable and never creates', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    h.native.clear();
    const w = await fresh();
    await expect(w.loadOrCreateWallet()).rejects.toBeInstanceOf(w.WalletKeyUnreadable);
    expect(h.putSecret).toHaveBeenCalledTimes(1);
  });

  it('marker set but no vault and no legacy key: unreadable, never creates', async () => {
    h.store.set(MARKER, identityOf('11'.repeat(32)));
    const w = await fresh();
    await expect(w.loadOrCreateWallet()).rejects.toBeInstanceOf(w.WalletKeyUnreadable);
    expect(h.putSecret).not.toHaveBeenCalled();
  });

  it('migrates a legacy plain key: same identity key, plain item gone', async () => {
    const legacy = '22'.repeat(32);
    h.store.set(LEGACY_KEY, legacy);
    h.store.set(MARKER, '1');
    const w = await fresh();
    const { isNew } = await w.loadWallet();
    expect(isNew).toBe(false);
    expect(h.authenticateAsync).toHaveBeenCalledTimes(1);
    expect(h.store.has(LEGACY_KEY)).toBe(false);
    expect(h.store.get(MARKER)).toBe(identityOf(legacy));
    expect(await vaultRoot()).toBe(legacy);
  });

  it('a legacy key left behind by an interrupted migration is removed on the next unlock', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    const root = await vaultRoot();
    h.store.set(LEGACY_KEY, root);
    const w = await fresh();
    await w.loadWallet();
    expect(h.store.has(LEGACY_KEY)).toBe(false);
  });

  it.each([MARKER, SENTINEL, LEGACY_KEY, 'assert.rootKeyEnvelope'])(
    'does not treat a failed read of %s as an empty phone', async key => {
      const w = await fresh();
      h.failRead = key;
      await expect(w.walletPresent()).rejects.toThrow('injected read failure');
      await expect(w.loadOrCreateWallet()).rejects.toThrow();
      await expect(w.restoreWallet(rootKeyToPhrase('44'.repeat(32)), { replace: false })).rejects.toThrow();
      expect(h.store.size).toBe(0);
      expect(h.native.size).toBe(0);
      expect(h.monitor).toEqual([]);
    }
  );

  it('keeps an unrelated legacy key and blocks both opening and replacement', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const other = '55'.repeat(32);
    h.store.set(LEGACY_KEY, other);
    const next = await fresh();
    await expect(next.loadWallet()).rejects.toMatchObject({ name: 'RecoveryPending' });
    await expect(next.restoreWallet(rootKeyToPhrase(other), { replace: true })).rejects.toThrow();
    expect(h.store.get(LEGACY_KEY)).toBe(other);
    expect(h.native.size).toBe(1);
  });

  it('retains a lone envelope for investigation', async () => {
    h.store.set('assert.rootKeyEnvelope', '{"v":1}');
    const w = await fresh();
    await expect(w.loadOrCreateWallet()).rejects.toThrow();
    expect(h.store.get('assert.rootKeyEnvelope')).toBe('{"v":1}');
  });

  it('an interrupted legacy migration (envelope written, no sentinel) finishes on the next unlock', async () => {
    const legacy = '44'.repeat(32);
    h.store.set(LEGACY_KEY, legacy);
    h.store.set(MARKER, '1');
    h.store.set('assert.rootKeyEnvelope', '{"v":1}');
    const w = await fresh();
    await w.loadWallet();
    expect(await vaultRoot()).toBe(legacy);
    expect(h.store.has(LEGACY_KEY)).toBe(false);
  });

  it('refuses to create without a screen lock', async () => {
    h.level = 'none';
    const w = await fresh();
    await expect(w.loadOrCreateWallet()).rejects.toThrow(/screen lock/);
    expect(h.store.has(SENTINEL)).toBe(false);
  });

  it('concurrent calls: one build, one key', async () => {
    const w = await fresh();
    const [a, b, c] = await Promise.all([w.loadOrCreateWallet(), w.loadOrCreateWallet(), w.loadWallet()]);
    expect(a.wallet).toBe(b.wallet);
    expect(b.wallet).toBe(c.wallet);
    expect(h.builds).toBe(1);
    expect(h.putSecret).toHaveBeenCalledTimes(1);
  });

  it('failed build is not cached, and the retry reuses the stored key', async () => {
    h.openLocalStorage.mockRejectedValueOnce(new Error('storage down'));
    const w = await fresh();
    await expect(w.loadOrCreateWallet()).rejects.toThrow('storage down');
    const { isNew } = await w.loadOrCreateWallet();
    expect(isNew).toBe(false);
    expect(h.putSecret).toHaveBeenCalledTimes(1);
  });

  it('loadWallet never creates a key', async () => {
    const w = await fresh();
    await expect(w.loadWallet()).rejects.toThrow(/no wallet/);
    expect(h.putSecret).not.toHaveBeenCalled();
  });
});

describe('restoreWallet', () => {
  const ROOT = '33'.repeat(32);
  const PHRASE = rootKeyToPhrase(ROOT);

  it('previews the same identity without provisioning or modifying the wallet', async () => {
    const w = await fresh();
    expect(w.recoveryIdentity(PHRASE)).toBe(identityOf(ROOT));
    expect(() => w.recoveryIdentity('abandon abandon')).toThrow();
    expect(h.store.size).toBe(0);
    expect(h.native.size).toBe(0);
    expect(await w.shouldCheckDidHistory()).toBe(false);
  });

  it('forgets rehearsal data and restoration history with the wallet', async () => {
    const w = await fresh();
    await w.restoreWallet(PHRASE, { replace: false });
    expect(await w.shouldCheckDidHistory()).toBe(true);
    h.store.set('assert.practice.v1', '{}');
    await w.deleteWalletFromDevice();
    expect(await w.shouldCheckDidHistory()).toBe(false);
    expect(h.store.has('assert.practice.v1')).toBe(false);
  });

  it('restores on a fresh phone, confirmed, with the marker set', async () => {
    const w = await fresh();
    await w.restoreWallet(PHRASE, { replace: false });
    expect(await vaultRoot()).toBe(ROOT);
    expect(h.store.get(MARKER)).toBe(identityOf(ROOT));
    expect(h.store.get(CONFIRMED)).toBe('restored:test:' + h.store.get(MARKER));
  });

  it("restore of the marker's own phrase opens without replace, after the key was lost", async () => {
    const w0 = await fresh();
    await w0.restoreWallet(PHRASE, { replace: false });
    h.native.clear();
    const w = await fresh();
    await expect(w.loadWallet()).rejects.toBeInstanceOf(w.WalletKeyUnreadable);
    await w.restoreWallet(PHRASE, { replace: false });
    expect(h.calls).not.toContain('delete portrait');
    expect(await vaultRoot()).toBe(ROOT);
  });

  it('restore of a different phrase throws DifferentWallet without replace', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    const w = await fresh();
    await expect(w.restoreWallet(PHRASE, { replace: false })).rejects.toBeInstanceOf(w.DifferentWallet);
    expect(await vaultRoot()).not.toBe(ROOT);
  });

  it('replace clears old wallet state and keeps its database', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    h.store.set(CONFIRMED, '1');
    h.store.set('assert.didState.sealed', 'old');
    h.store.set('assert.pendingSponsor.sealed', 'old');
    h.store.set('assert.photoChoice', 'keep');
    const w = await fresh();
    await w.restoreWallet(PHRASE, { replace: true, expected: await w.restoreReference() });
    expect(h.store.has('assert.photoChoice')).toBe(false);
    expect(h.store.has('assert.didState.sealed')).toBe(false);
    expect(h.store.has('assert.pendingSponsor.sealed')).toBe(false);
    expect(h.calls).toContain('delete portrait');
    expect(h.calls).toContain('delete face check');
    expect(h.deleteDatabaseAsync).not.toHaveBeenCalled();
    expect(await vaultRoot()).toBe(ROOT);
    expect(h.store.get(MARKER)).toBe(identityOf(ROOT));
  });

  it('replace asks for a user check first; a cancelled check changes nothing', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    const before = await vaultRoot();
    const w = await fresh();
    h.getSecret.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'cancelled' }));
    await expect(w.restoreWallet(PHRASE, { replace: true, expected: await w.restoreReference() })).rejects.toThrow('Unlock was cancelled or did not succeed.');
    expect(await vaultRoot()).toBe(before);
  });

  it("a replace cancelled at the new key's prompt keeps the old wallet's state", async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    h.store.set(CONFIRMED, '1');
    h.store.set('assert.didState.sealed', 'old');
    h.store.set('assert.pendingSponsor.sealed', 'old');
    const w = await fresh();
    h.putSecret.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'cancelled' }));
    await expect(w.restoreWallet(PHRASE, { replace: true, expected: await w.restoreReference() })).rejects.toThrow();
    expect(h.store.get('assert.didState.sealed')).toBe('old');
    expect(h.store.get('assert.pendingSponsor.sealed')).toBe('old');
    expect(h.store.get(CONFIRMED)).toBe('1');
  });

  it("a legacy wallet (marker '1') with a different plain key needs replace", async () => {
    h.store.set(LEGACY_KEY, '55'.repeat(32));
    h.store.set(MARKER, '1');
    const w = await fresh();
    await expect(w.restoreWallet(PHRASE, { replace: false })).rejects.toBeInstanceOf(w.DifferentWallet);
    expect(h.store.get(LEGACY_KEY)).toBe('55'.repeat(32));
  });

  it("a legacy wallet (marker '1') restores its own phrase without replace", async () => {
    h.store.set(LEGACY_KEY, ROOT);
    h.store.set(MARKER, '1');
    const w = await fresh();
    await w.restoreWallet(PHRASE, { replace: false });
    expect(await vaultRoot()).toBe(ROOT);
  });

  it('keeps a vault with no marker and refuses even an explicit replacement', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const previous = await vaultRoot();
    h.store.delete(MARKER);
    expect(await w.walletPresent()).toBe(true);
    await expect(w.restoreWallet(PHRASE, { replace: true, expected: await w.restoreReference() })).rejects.toThrow();
    expect(await vaultRoot()).toBe(previous);
  });

  it('a known different wallet is not marked unknown', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    const w = await fresh();
    await expect(w.restoreWallet(PHRASE, { replace: false })).rejects.toMatchObject({ name: 'DifferentWallet', unknown: false });
  });

  it('keeps a failed first open pending until the database can be initialized', async () => {
    h.openLocalStorage.mockRejectedValueOnce(new Error('storage down'));
    const w = await fresh();
    await expect(w.restoreWallet(PHRASE, { replace: false })).rejects.toMatchObject({ name: 'RecoveryPending' });
    expect(h.store.has(MARKER)).toBe(false);
    expect(h.monitor).toEqual([]);
    await (await fresh()).loadWallet();
    expect(await vaultRoot()).toBe(ROOT);
    expect(h.store.get(MARKER)).toBe(identityOf(ROOT));
  });

  it('a bad phrase changes nothing', async () => {
    const w = await fresh();
    await expect(w.restoreWallet('abandon abandon', { replace: false })).rejects.toThrow();
    expect(h.store.size).toBe(0);
  });
});

describe('wallet storage', () => {
  it('keeps the data on this phone: the legacy file is migrated, then the per-key encrypted one opened', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const root = await vaultRoot();
    const name = walletDatabaseName('test', identityOf(root));
    expect(h.migrateLegacyDatabase).toHaveBeenCalledWith('test', name, walletDatabaseKey(root), identityOf(root));
    expect(h.openLocalStorage).toHaveBeenCalledWith('test', identityOf(root), expect.anything(), walletDatabaseKey(root), undefined, true, walletDatabaseName('test', identityOf(root)), true);
    expect(h.migrateLegacyDatabase.mock.invocationCallOrder[0]).toBeLessThan(h.openLocalStorage.mock.invocationCallOrder[0]!);
  });

  it('a storage server chosen in an earlier build is ignored: the data stays on this phone', async () => {
    h.store.set(STORAGE, 'https://storage.test');
    const w = await fresh();
    await w.loadOrCreateWallet();
    expect(h.openLocalStorage).toHaveBeenCalledTimes(1);
  });

  it('starts the Monitor once the wallet is open, and stops it before the database closes', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    expect(h.monitor).toEqual(['start']);
    await w.deleteWalletFromDevice();
    expect(h.monitor).toEqual(['start', 'stop', 'close db']);
  });

  it('a restore over an open wallet stops its Monitor before closing its database', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    await w.restoreWallet(rootKeyToPhrase('44'.repeat(32)), { replace: true, expected: await w.restoreReference() });
    expect(h.monitor).toEqual(['start', 'stop', 'close db', 'close db']);
  });
});

describe('backup phrase in memory', () => {
  it('requires a fresh check for every reveal, even on a newly created wallet', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const held = rootKeyToPhrase(await vaultRoot());
    h.getSecret.mockClear();
    expect(await w.revealBackupPhrase()).toBe(held);
    expect(await w.revealBackupPhrase()).toBe(held);
    expect(h.getSecret.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('showing the phrase before the wallet was unlocked in this process asks once, not twice', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    const phrase = rootKeyToPhrase(await vaultRoot());
    h.store.set(CONFIRMED, '1');
    const w = await fresh();
    h.getSecret.mockClear();
    expect(await w.revealBackupPhrase()).toBe(phrase);
    expect(h.getSecret).toHaveBeenCalledTimes(1);
  });

  it('on a degraded phone, showing the phrase before unlock asks the app check once', async () => {
    h.level = 'degraded';
    const w0 = await fresh();
    await w0.loadOrCreateWallet(true);
    h.store.set(CONFIRMED, '1');
    const w = await fresh();
    h.authenticateAsync.mockClear();
    await w.revealBackupPhrase();
    expect(h.authenticateAsync).toHaveBeenCalledTimes(1);
  });

  it('compares valid backups without opening a session or writing any wallet data', async () => {
    const first = await fresh();
    await first.loadOrCreateWallet();
    const original = await vaultRoot();
    const w = await fresh();
    h.getSecret.mockClear();
    const before = new Map(h.store);
    const ref = await w.backupReference();
    expect(h.getSecret).toHaveBeenCalledOnce();
    expect(w.recoveryIdentity(rootKeyToPhrase(original))).toBe(ref);
    expect(w.recoveryIdentity(rootKeyToPhrase('44'.repeat(32)))).not.toBe(ref);
    expect(h.store).toEqual(before);
    expect(h.builds).toBe(1);
    expect(h.native.size).toBe(1);
    await w.loadWallet();
    expect(h.getSecret).toHaveBeenCalledTimes(2);
  });
});

describe('deleteWalletFromDevice', () => {
  async function withWallet() {
    const w = await fresh();
    await w.loadOrCreateWallet();
    h.store.set(CONFIRMED, '1');
    h.store.set('assert.didState.sealed', 'x');
    h.store.set('assert.pendingSponsor.sealed', 'x');
    h.calls = [];
    h.getSecret.mockClear();
    return w;
  }

  it('rechecks, then removes state, database, marker, and the vault last', async () => {
    const w = await withWallet();
    const root = await vaultRoot();
    h.getSecret.mockClear();
    h.calls = [];
    await w.deleteWalletFromDevice();
    expect(h.getSecret).toHaveBeenCalledTimes(1);
    const at = (s: string) => h.calls.indexOf(s);
    expect(root).toMatch(/^[0-9a-f]{64}$/);
    const db = 'delete dbs test';
    expect(at(`delete ${CONFIRMED}`)).toBeGreaterThanOrEqual(0);
    expect(at(`delete ${CONFIRMED}`)).toBeLessThan(at(db));
    expect(at(db)).toBeLessThan(at(`delete ${MARKER}`));
    expect(at(`delete ${MARKER}`)).toBeLessThan(at('delete kek'));
    expect(at('delete kek')).toBeLessThan(at(`delete ${SENTINEL}`));
    expect([...h.store.keys()]).toEqual([]);
    expect(h.native.size).toBe(0);
    expect(h.destroy).toHaveBeenCalledTimes(1);
  });

  it('works when the vault is unreadable, after the app-level prompt', async () => {
    const w = await withWallet();
    h.native.clear();
    await w.deleteWalletFromDevice();
    expect(h.authenticateAsync).toHaveBeenCalledTimes(1);
    expect([...h.store.keys()]).toEqual([]);
  });

  it('a failed check deletes nothing', async () => {
    const w = await withWallet();
    h.getSecret.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'cancelled' }));
    const before = new Map(h.store);
    await expect(w.deleteWalletFromDevice()).rejects.toThrow();
    expect(h.store).toEqual(before);
    expect(h.calls).not.toContain('delete portrait');
    expect(h.calls).not.toContain('delete face check');
  });

  it('forgets the photo choice, so a new wallet asks again', async () => {
    const w = await withWallet();
    h.store.set('assert.photoChoice', 'keep');
    await w.deleteWalletFromDevice();
    expect(h.store.has('assert.photoChoice')).toBe(false);
  });

  it('removes the card photo before the marker and the vault go', async () => {
    const w = await withWallet();
    h.calls = [];
    await w.deleteWalletFromDevice();
    const at = (c: string) => h.calls.findIndex((x) => x.startsWith(c));
    expect(at('delete portrait')).toBeGreaterThanOrEqual(0);
    expect(at('delete portrait')).toBeLessThan(at(`delete ${MARKER}`));
    expect(at('delete portrait')).toBeLessThan(at('delete kek'));
    expect(at('delete face check')).toBeGreaterThanOrEqual(0);
    expect(at('delete face check')).toBeLessThan(at(`delete ${MARKER}`));
  });

  it('drops the open wallet and the held phrase, so the next load finds no wallet and create makes a new key', async () => {
    const w = await withWallet();
    const oldRoot = await vaultRoot();
    await w.deleteWalletFromDevice();
    await expect(w.loadWallet()).rejects.toThrow('There is no wallet on this phone yet.');
    await w.loadOrCreateWallet();
    expect(await vaultRoot()).not.toBe(oldRoot);
  });

  it('fails when the plain legacy key survives its deletes, instead of claiming the wallet is gone', async () => {
    h.store.set(LEGACY_KEY, '55'.repeat(32));
    h.store.set(MARKER, '1');
    const w = await fresh();
    await w.loadWallet();
    // The migration's own delete of the plain key silently did nothing.
    h.store.set(LEGACY_KEY, '55'.repeat(32));
    h.stuck.set(LEGACY_KEY, 9);
    await expect(w.deleteWalletFromDevice()).rejects.toThrow('could not be deleted');
  });
});

describe('review fixes', () => {
  const ROOT = '33'.repeat(32);
  const PHRASE = rootKeyToPhrase(ROOT);

  it('a flow holding the open wallet keeps its key: a stronger protection the phone gains waits for the next launch', async () => {
    h.level = 'degraded';
    const w = await fresh();
    await w.loadOrCreateWallet(true);
    h.store.set(CONFIRMED, '1');
    const v = await import('./keyVault');
    h.level = 'protected';
    const puts = h.putSecret.mock.calls.length;
    // Showing the phrase mid-flow, then the flow storing the certifier's payment.
    await w.revealBackupPhrase();
    expect(h.putSecret.mock.calls.length).toBe(puts);
    await v.sealedSet('pendingSponsor', 'payment');
    expect(await v.sealedGet('pendingSponsor')).toBe('payment');
    expect(h.builds).toBe(1);
    expect(await v.currentPolicy()).toBe('degraded');
    const w2 = await fresh();
    await w2.loadWallet();
    const v2 = await import('./keyVault');
    expect(await v2.currentPolicy()).toBe('protected');
  });

  it('never silently creates over a missing marker', async () => {
    const first = await fresh();
    await first.loadOrCreateWallet();
    const old = await vaultRoot();
    h.store.delete(MARKER);
    const w = await fresh();
    await expect(w.loadOrCreateWallet()).rejects.toThrow();
    expect(await vaultRoot()).toBe(old);
  });

  it('a plain legacy key that survives its delete on unlock fails the unlock', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    const root = await vaultRoot();
    h.store.set(LEGACY_KEY, root);
    h.stuck.set(LEGACY_KEY, 9);
    const w = await fresh();
    await expect(w.loadWallet()).rejects.toMatchObject({ name: 'DeleteIncomplete' });
  });

  it('a plain legacy key that survives its delete after the move fails the move', async () => {
    h.store.set(LEGACY_KEY, '22'.repeat(32));
    h.store.set(MARKER, '1');
    h.stuck.set(LEGACY_KEY, 9);
    const w = await fresh();
    await expect(w.loadWallet()).rejects.toMatchObject({ name: 'RecoveryPending' });
  });

  it('a plain legacy key that survives its delete fails the restore', async () => {
    h.store.set(LEGACY_KEY, ROOT);
    h.store.set(MARKER, '1');
    h.stuck.set(LEGACY_KEY, 9);
    const w = await fresh();
    await expect(w.restoreWallet(PHRASE, { replace: false })).rejects.toMatchObject({ name: 'RecoveryPending' });
  });

  it('resumes authenticated deletion after the marker was removed', async () => {
    const first = await fresh();
    await first.loadOrCreateWallet();
    h.stuck.set(SENTINEL, 2);
    await expect(first.deleteWalletFromDevice()).rejects.toThrow();
    expect(h.store.has(MARKER)).toBe(false);
    const w = await fresh();
    await expect(w.walletPresent()).rejects.toThrow();
    await w.resumeRecovery();
    await w.resumeRecovery();
    expect(await w.walletPresent()).toBe(false);
    expect(h.native.size).toBe(0);
    expect(h.store.size).toBe(0);
  });

  it('a same-wallet restore keeps the pending sponsor payment and DID state', async () => {
    const w0 = await fresh();
    await w0.restoreWallet(PHRASE, { replace: false });
    const v0 = await import('./keyVault');
    await v0.sealedSet('pendingSponsor', 'payment');
    h.native.clear();
    const w = await fresh();
    await w.restoreWallet(PHRASE, { replace: false });
    const v = await import('./keyVault');
    expect(await v.sealedGet('pendingSponsor')).toBe('payment');
  });

  it('delete falls back to the app check when the phone can no longer run the check the key needs', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const v = await import('./keyVault');
    v.forgetUnlock();
    h.getSecret.mockRejectedValueOnce(Object.assign(new Error('no fingerprints'), { code: 'nocheck' }));
    await w.deleteWalletFromDevice();
    expect(h.authenticateAsync).toHaveBeenCalledTimes(1);
    expect([...h.store.keys()]).toEqual([]);
  });
});

describe('recovery interruption', () => {
  const a = '33'.repeat(32);
  const b = '44'.repeat(32);
  it.each(['assert.vault.candidate', 'assert.vault', 'assert.restoredIdentity', MARKER, CONFIRMED])(
    'keeps one consistent identity across failure at %s', async (key) => {
      const w = await fresh();
      await w.restoreWallet(rootKeyToPhrase(a), { replace: false });
      h.failWrite = key;
      await w.restoreWallet(rootKeyToPhrase(b), { replace: true, expected: await w.restoreReference() }).catch(() => undefined);
      h.failWrite = '';
      const next = await fresh();
      await next.loadWallet();
      const root = await vaultRoot();
      expect(root).toBe(key === 'assert.vault.candidate' ? a : b);
      expect(h.native.size).toBe(1);
      expect(h.store.has('assert.vault.candidate')).toBe(false);
      expect(await next.markerIdentity()).toEqual(identityOf(root));
      expect(await next.shouldCheckDidHistory()).toBe(true);
    }
  );

  it.each(['assert.vault.candidate', SENTINEL, 'assert.restoredIdentity', MARKER, CONFIRMED])(
    'recovers from a lost acknowledgement at %s', async key => {
      const w = await fresh();
      await w.loadOrCreateWallet();
      const original = await vaultRoot();
      const expected = await w.restoreReference();
      h.afterWrite = key;
      await expect(w.restoreWallet(rootKeyToPhrase(b), { replace: true, expected })).rejects.toThrow();
      h.afterWrite = '';
      const next = await fresh();
      await next.resumeRecovery();
      await next.resumeRecovery();
      const selected = key === 'assert.vault.candidate' ? original : b;
      expect(await vaultRoot()).toBe(selected);
      expect(await next.markerIdentity()).toBe(identityOf(selected));
      expect(await next.shouldCheckDidHistory()).toBe(selected === b);
      expect(h.native.size).toBe(1);
    }
  );

  it('replays a durable selection even if SQLite did not return its acknowledgement', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const j = await (await import('./recoveryJournal')).journal();
    const commit = j.commit;
    vi.spyOn(j, 'commit').mockImplementationOnce(async id => {
      await commit(id);
      throw new Error('lost acknowledgement');
    });
    const expected = await w.restoreReference();
    await expect(w.restoreWallet(rootKeyToPhrase(b), { replace: true, expected })).rejects.toMatchObject({ name: 'RecoveryPending' });
    expect(h.native.size).toBe(2);
    const next = await fresh();
    await expect(next.walletPresent()).rejects.toThrow();
    await next.resumeRecovery();
    expect(await vaultRoot()).toBe(b);
    expect(h.native.size).toBe(1);
  });

  it('blocks stale, overlapping and disabled replacement attempts before any write', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const expected = await w.restoreReference();
    const before = new Map(h.store);
    const phrase = rootKeyToPhrase(b);
    await expect(w.restoreWallet(phrase, { replace: true })).rejects.toThrow();
    await expect(w.restoreWallet(phrase, { replace: true, expected: { ...expected, generation: 'stale' } })).rejects.toThrow();
    vi.stubEnv('EXPO_PUBLIC_ENABLE_WALLET_REPLACEMENT', '0');
    await expect(w.restoreWallet(phrase, { replace: true, expected })).rejects.toThrow();
    const check = w.backupReference();
    await expect(w.deleteWalletFromDevice()).rejects.toThrow();
    await expect(check).resolves.toBe(expected.identity);
    expect(h.store).toEqual(before);
    expect(h.native.size).toBe(1);
  });

  it('keeps the existing wallet when the destination does not verify', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const expected = await w.restoreReference();
    const before = new Map(h.store);
    h.inspectDestination.mockRejectedValueOnce(new Error('unreadable'));
    await expect(w.restoreWallet(rootKeyToPhrase(b), { replace: true, expected })).rejects.toThrow('unreadable');
    expect(h.store).toEqual(before);
    expect(h.native.size).toBe(1);
    await (await fresh()).loadWallet();
    expect(identityOf(await vaultRoot())).toBe(expected.identity);
  });

  it('pauses on a second failure during cleanup and never opens a mixed wallet', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    h.store.set('assert.didState.sealed', 'old');
    h.stuck.set('assert.didState.sealed', 4);
    const expected = await w.restoreReference();
    await expect(w.restoreWallet(rootKeyToPhrase(b), { replace: true, expected })).rejects.toThrow();
    const next = await fresh();
    await expect(next.loadWallet()).rejects.toThrow();
    expect(h.monitor).toEqual(['start', 'stop', 'close db', 'close db', 'close db']);
    expect(h.native.size).toBe(2);
    await next.resumeRecovery();
    await next.loadWallet();
    expect(h.store.has('assert.didState.sealed')).toBe(false);
    expect(await vaultRoot()).toBe(b);
    expect(h.native.size).toBe(1);
  });

  it('preserves evidence after a partial device restore and asks about legacy DID history', async () => {
    const w = await fresh();
    h.hasWalletDatabase.mockReturnValue(true);
    await expect(w.loadOrCreateWallet()).rejects.toThrow();
    await expect(w.restoreWallet(rootKeyToPhrase(a), { replace: false })).rejects.toThrow();
    expect(h.native.size).toBe(0);
    h.hasWalletDatabase.mockReturnValue(false);
    await w.loadOrCreateWallet();
    const sentinel = JSON.parse(h.store.get(SENTINEL)!);
    delete sentinel.createdHere;
    h.store.set(SENTINEL, JSON.stringify(sentinel));
    expect(await w.shouldCheckDidHistory()).toBe(true);
  });

  it('does not treat a temporary lockout as key loss', async () => {
    const w = await fresh();
    await w.restoreWallet(rootKeyToPhrase(a), { replace: false });
    h.getSecret.mockRejectedValueOnce(Object.assign(new Error('locked'), { code: 'lockout' }));
    const before = new Map(h.store);
    await expect(w.restoreWallet(rootKeyToPhrase(a), { replace: false })).rejects.toMatchObject({ name: 'CheckUnavailable' });
    expect(h.store).toEqual(before);
    expect(h.native.size).toBe(1);
  });

  it('does not rewrite a working vault to restore the same wallet', async () => {
    const w = await fresh();
    await w.restoreWallet(rootKeyToPhrase(a), { replace: false });
    const before = new Map(h.store);
    h.failWrite = SENTINEL;
    await w.restoreWallet(rootKeyToPhrase(a), { replace: false });
    expect(h.store).toEqual(before);
    expect(await vaultRoot()).toBe(a);
  });
});

describe('device-only repairs', () => {
  const root = '66'.repeat(32);
  const phrase = rootKeyToPhrase(root);
  const other = rootKeyToPhrase('77'.repeat(32));

  it.each([false, true])('recovers marker failure without another identity (migration=%s)', async legacy => {
    if (legacy) h.store.set(LEGACY_KEY, root);
    h.failWrite = MARKER;
    await expect((await fresh()).loadOrCreateWallet()).rejects.toThrow();
    const original = await vaultRoot();
    h.failWrite = '';
    const next = await fresh();
    await next.loadWallet();
    expect(await vaultRoot()).toBe(original);
    if (legacy) expect(original).toBe(root);
    expect(h.store.get(MARKER)).toBe(identityOf(original));
    expect(h.store.has(CONFIRMED)).toBe(false);
    expect(await next.shouldCheckDidHistory()).toBe(legacy);
    expect(h.native.size).toBe(1);
  });

  it.each(['{', JSON.stringify({ v: 1, kekId: 'aa', policy: 'protected', alias: 'unrelated' })])(
    'does not begin deleting with a corrupt descriptor %s', async corrupt => {
      const w = await fresh();
      await w.loadOrCreateWallet();
      h.store.set(SENTINEL, corrupt);
      const before = new Map(h.store);
      await expect(w.deleteWalletFromDevice()).rejects.toThrow();
      expect(h.store).toEqual(before);
      expect(h.calls).not.toContain('delete dbs test');
    });

  it('blocks orphaned deletion until renewed consent, even through direct routes', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    h.stuck.set(MARKER, 2);
    await expect(w.deleteWalletFromDevice()).rejects.toThrow();
    h.db = nodeSqliteDatabase();
    const next = await fresh();
    const before = new Map(h.store);
    await expect(next.resumeRecovery()).rejects.toThrow();
    await expect(next.loadWallet()).rejects.toThrow();
    await expect(next.restoreReference(phrase)).rejects.toThrow();
    await expect(next.revealBackupPhrase()).rejects.toThrow();
    expect(h.store).toEqual(before);
    h.getSecret.mockRejectedValueOnce(Object.assign(new Error(), { code: 'cancelled' }));
    await expect(next.deleteWalletFromDevice()).rejects.toThrow();
    expect(h.store).toEqual(before);
    await next.deleteWalletFromDevice();
    expect(await next.walletPresent()).toBe(false);
  });

  it('repairs a pre-journal marker only after a fresh unlock with consistent records', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const marker = h.store.get(MARKER);
    h.store.delete(MARKER);
    const next = await fresh();
    h.getSecret.mockRejectedValueOnce(Object.assign(new Error(), { code: 'cancelled' }));
    await expect(next.repairMarker()).rejects.toThrow();
    expect(h.store.has(MARKER)).toBe(false);
    h.store.set('assert.restoredIdentity', identityOf(root));
    await expect(next.repairMarker()).rejects.toThrow();
    expect(h.store.has(MARKER)).toBe(false);
    h.store.delete('assert.restoredIdentity');
    await next.repairMarker();
    expect(h.store.get(MARKER)).toBe(marker);
    expect(h.native.size).toBe(1);
  });

  it('blocks replay if a verified destination database disappears', async () => {
    const w = await fresh();
    h.inspectDestination.mockResolvedValue(true);
    h.openLocalStorage.mockRejectedValueOnce(new Error('interrupted'));
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
    h.inspectDestination.mockResolvedValue(false);
    const next = await fresh();
    await expect(next.resumeRecovery()).rejects.toThrow();
    expect(h.openLocalStorage).toHaveBeenCalledTimes(1);
    expect(h.store.has(MARKER)).toBe(false);
    h.inspectDestination.mockResolvedValue(true);
    await next.resumeRecovery();
    expect(await vaultRoot()).toBe(root);
  });

  it('allows only the committed words to repair a missing native key', async () => {
    const w = await fresh();
    h.failWrite = MARKER;
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
    h.failWrite = '';
    h.native.clear();
    const next = await fresh();
    await expect(next.resumeRecovery()).rejects.toThrow();
    const expected = await next.restoreReference(phrase);
    expect(expected.repair).toBe('committed');
    await expect(next.restoreWallet(other, { expected, replace: true })).rejects.toThrow();
    h.authenticateAsync.mockResolvedValueOnce({ success: false, error: 'user_cancel' });
    await expect(next.restoreWallet(phrase, { expected, replace: false })).rejects.toThrow();
    expect(h.native.size).toBe(0);
    await next.restoreWallet(phrase, { expected, replace: false });
    expect(await vaultRoot()).toBe(root);
    expect(h.native.size).toBe(1);
  });

  it('keeps the previous alias and state until storage registration succeeds', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const alias = [...h.native.keys()][0]!;
    h.store.set('assert.didState.sealed', 'old');
    h.openLocalStorage.mockRejectedValueOnce(new Error('cannot initialize'));
    await expect(w.restoreWallet(phrase, { replace: true, expected: await w.restoreReference() })).rejects.toThrow();
    expect(h.native.has(alias)).toBe(true);
    expect(h.store.get('assert.didState.sealed')).toBe('old');
    expect(h.monitor).toEqual(['start', 'stop', 'close db']);
    await (await fresh()).resumeRecovery();
    expect(h.native.has(alias)).toBe(false);
    expect(await vaultRoot()).toBe(root);
  });

  it('requires explicit consent before writing a degraded key', async () => {
    h.level = 'degraded';
    const w = await fresh();
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toMatchObject({ name: 'ConsentRequired' });
    expect(h.putSecret).not.toHaveBeenCalled();
    await w.restoreWallet(phrase, { replace: false, allowDegraded: true });
    expect(await vaultRoot()).toBe(root);
  });

  it('checks transferred files again after preview, then requires device authentication', async () => {
    h.hasWalletDatabase.mockReturnValue(true);
    const w = await fresh();
    await expect(w.restoreReference(phrase)).rejects.toThrow('unverified');
    h.probe.mockResolvedValue(undefined);
    const expected = await w.restoreReference(phrase);
    expect(expected.repair).toBe('files');
    expect(h.probe).toHaveBeenCalledWith(walletDatabaseName('test', identityOf(root)), walletDatabaseKey(root), identityOf(root), 'test');
    h.probe.mockRejectedValueOnce(new Error('changed'));
    await expect(w.restoreWallet(phrase, { expected, replace: false })).rejects.toThrow('changed');
    h.authenticateAsync.mockResolvedValueOnce({ success: false });
    await expect(w.restoreWallet(phrase, { expected, replace: false })).rejects.toThrow();
    expect(h.putSecret).not.toHaveBeenCalled();
    await w.restoreWallet(phrase, { expected, replace: false });
    expect(await vaultRoot()).toBe(root);
    expect(h.migrateLegacyDatabase).not.toHaveBeenCalled();
  });
});

describe('recovery failure boundaries', () => {
  const root = '66'.repeat(32);
  const phrase = rootKeyToPhrase(root);
  const other = rootKeyToPhrase('77'.repeat(32));
  const candidate = 'assert.vault.candidate';

  it('stops activation if the verified file reminder cannot be saved', async () => {
    const w = await fresh();
    const { digest } = await import('../recovery/identityFile');
    const subject = identityOf(root);
    h.failWrite = 'assert.identity.intent.v1.' + digest('test:' + subject);
    const file = { subject, network: 'test' as const, fingerprint: 'a'.repeat(64), digest: 'c'.repeat(64),
      count: 1, networkId: false, localId: true, pending: 0, created: Date.now(),
      cards: ['b'.repeat(64)], requests: [], unfinishedDid: false };
    await expect(w.restoreWallet(phrase, { replace: false, file })).rejects.toThrow();
    expect(await w.walletPresent()).toBe(false);
    h.failWrite = '';
    await w.restoreWallet(phrase, { replace: false, file });
    expect(await w.walletPresent()).toBe(true);
  });

  it('preserves verified ID intent across restart, blocks a fresh ID and clears it on deletion', async () => {
    const w = await fresh();
    const subject = identityOf(root);
    const file = { subject, network: 'test' as const, fingerprint: 'a'.repeat(64), digest: 'c'.repeat(64),
      count: 1, networkId: true, localId: false, pending: 0, created: Date.now(), did: 'did:bsv:expected',
      cards: ['b'.repeat(64)], requests: [], unfinishedDid: false };
    await w.restoreWallet(phrase, { replace: false, file });
    const reopened = await fresh();
    await reopened.loadWallet();
    const { identityIntent, rememberIntent } = await import('./identityIntent');
    const intent = await identityIntent(subject);
    expect(intent?.file).toBe(file.fingerprint);
    expect(JSON.stringify(intent)).not.toContain(file.did);
    await expect(rememberIntent(subject, { ...file, did: 'different' }, 'next')).rejects.toThrow();
    expect(await identityIntent(identityOf('77'.repeat(32)))).toBeNull();
    const wallet = new ProtoWallet(new PrivateKey(root, 'hex')) as unknown as WalletInterface;
    const store = await (await import('./didStore')).didStoreForWallet(wallet);
    await expect(store.load()).rejects.toMatchObject({ name: 'DidHistoryPending' });
    await reopened.deleteWalletFromDevice();
    expect(await identityIntent(subject)).toBeNull();
  });

  it.each(['assert.didState', 'assert.didState.sealed', 'assert.pendingSponsorPayment', 'assert.pendingSponsor.sealed'])(
    'preserves isolated %s and refuses new ownership', async name => {
      const w = await fresh();
      h.store.set(name, 'unverified');
      expect(await w.walletPresent()).toBe(true);
      await expect(w.loadOrCreateWallet()).rejects.toThrow();
      await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
      expect(h.store.get(name)).toBe('unverified');
      expect(h.native.size).toBe(0);
    });

  it('holds a wallet across cancellation and rejects stale DID reads and writes', async () => {
    const w = await fresh();
    const { didStoreForWallet } = await import('./didStore');
    await w.restoreWallet(phrase, { replace: false });
    await w.loadWallet();
    const did = await didStoreForWallet();
    let release!: () => void;
    const wait = new Promise<void>(resolve => { release = resolve; });
    const state = { stage: 'document-signed' as const, issuanceTxid: 'i', documentTxid: 'd' };
    const job = w.withWalletJob(async () => { await wait; await did.save(state); });
    await expect(w.deleteWalletFromDevice()).rejects.toMatchObject({ name: 'WalletBusy' });
    release();
    await job;
    h.store.delete('assert.didState.sealed');
    expect(await did.load()).toMatchObject(state);
    await w.deleteWalletFromDevice();
    await w.restoreWallet(other, { replace: false });
    await expect(did.load()).rejects.toThrow();
    await expect(did.save(state)).rejects.toThrow();
    await w.loadWallet();
    expect(await (await didStoreForWallet()).load()).toBeNull();
  });

  it('blocks document jobs until the quiz result survives a read and retries after a failed write', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const work = vi.fn(async () => true);
    h.failWrite = CONFIRMED;
    await expect(w.confirmBackupQuiz(() => true)).rejects.toThrow();
    h.failWrite = '';
    await expect(w.confirmBackupQuiz(() => false)).rejects.toThrow();
    await expect(w.withWalletJob(work)).rejects.toThrow();
    expect(work).not.toHaveBeenCalled();
    await w.confirmBackupQuiz(() => true);
    expect(await w.withWalletJob(work)).toBe(true);
  });

  it('requires a new successful device check before returning to a cached session', async () => {
    const w = await fresh();
    const original = await w.loadOrCreateWallet();
    expect(w.lockSession()).toBe(true);
    await expect(w.loadWallet()).rejects.toThrow();
    h.getSecret.mockRejectedValueOnce(Object.assign(new Error(), { code: 'cancelled' }));
    await expect(w.unlockSession()).rejects.toThrow();
    expect(w.sessionLocked()).toBe(true);
    await w.unlockSession();
    expect((await w.loadWallet()).wallet).toBe(original.wallet);
  });

  it('drains a failed close before building a replacement monitor', async () => {
    const w = await fresh();
    const original = await w.loadOrCreateWallet();
    h.destroy.mockRejectedValueOnce(new Error('close failed'));
    await expect(w.deleteWalletFromDevice()).rejects.toThrow('close failed');
    expect((await w.loadWallet()).wallet).not.toBe(original.wallet);
    expect(h.monitor).toEqual(['start', 'stop', 'stop', 'close db', 'start']);
  });

  it('rejects preflight before selection and keeps the previous wallet usable', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const before = h.store.get(SENTINEL);
    h.preview.mockRejectedValue(new Error('provider failed'));
    await expect(w.restoreWallet(phrase, { replace: true, expected: await w.restoreReference() })).rejects.toThrow('provider failed');
    expect(h.store.get(SENTINEL)).toBe(before);
    expect(h.store.has(candidate)).toBe(false);
    expect(h.native.size).toBe(1);
    expect((await w.loadWallet()).isNew).toBe(false);
  });

  it('does not report success for a matching key with unavailable storage', async () => {
    const w = await fresh();
    await w.restoreWallet(phrase, { replace: false });
    h.openLocalStorage.mockRejectedValue(new Error('storage failed'));
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow('storage failed');
    expect(await vaultRoot()).toBe(root);
  });

  it('reports a legacy conflict before selecting a restored key', async () => {
    const w = await fresh();
    h.migrateLegacyDatabase.mockRejectedValue(new Error('conflicting stores'));
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow('conflicting stores');
    expect(h.store.has(SENTINEL)).toBe(false);
    expect(h.native.size).toBe(0);
  });

  it('can keep a working previous wallet when real registration fails after preflight', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const before = h.store.get(SENTINEL);
    h.openLocalStorage.mockRejectedValueOnce(new Error('storage failed'));
    await expect(w.restoreWallet(phrase, { replace: true, expected: await w.restoreReference() })).rejects.toThrow();
    expect(await w.canCancelSetup()).toBe(true);
    h.getSecret.mockRejectedValueOnce(Object.assign(new Error(), { code: 'cancelled' }));
    await expect(w.cancelSetup()).rejects.toThrow();
    expect(h.native.size).toBe(2);
    await w.cancelSetup();
    expect(h.store.get(SENTINEL)).toBe(before);
    expect(h.native.size).toBe(1);
    expect((await w.loadWallet()).isNew).toBe(false);
  });

  it('repairs orphaned selection only with matching words, a fresh decision and device authentication', async () => {
    const w = await fresh();
    h.failWrite = SENTINEL;
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
    h.failWrite = '';
    h.db = nodeSqliteDatabase();
    const next = await fresh();
    await expect(next.resumeRecovery()).rejects.toThrow();
    const expected = await next.restoreReference(phrase);
    expect(expected.repair).toBe('orphan');
    await expect(next.restoreWallet(other, { replace: true, expected })).rejects.toThrow();
    h.authenticateAsync.mockResolvedValueOnce({ success: false });
    await expect(next.restoreWallet(phrase, { replace: false, expected })).rejects.toThrow();
    expect(h.store.has(SENTINEL)).toBe(false);
    await next.restoreWallet(phrase, { replace: false, expected });
    expect(await vaultRoot()).toBe(root);
  });

  it('recovers the selected wallet when both the marker write and the journal are lost', async () => {
    const w = await fresh();
    h.failWrite = MARKER;
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
    h.failWrite = '';
    h.db = nodeSqliteDatabase();
    const next = await fresh();
    expect(await next.canCancelSetup()).toBe(false);
    await next.resumeRecovery();
    expect(h.store.get(MARKER)).toBe(identityOf(root));
    expect(h.store.has(candidate)).toBe(false);
    expect(await vaultRoot()).toBe(root);
  });

  it.each([false, true])('locks after restoration before first open (replayed=%s)', async replay => {
    let w = await fresh();
    if (replay) {
      h.failWrite = MARKER;
      await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
      h.failWrite = '';
      w = await fresh();
      await w.resumeRecovery();
    } else await w.restoreWallet(phrase, { replace: false });
    h.getSecret.mockClear();
    expect(w.lockSession()).toBe(true);
    await expect(w.loadWallet()).rejects.toThrow();
    await expect(w.withWalletSession(async () => {})).rejects.toThrow();
    await w.unlockSession();
    expect(h.getSecret).toHaveBeenCalledOnce();
    expect((await w.loadWallet()).isNew).toBe(false);
  });

  it('tracks both native handles when the stronger descriptor cannot be published', async () => {
    h.level = 'degraded';
    await (await fresh()).loadOrCreateWallet(true);
    h.level = 'protected';
    h.putSecret.mockImplementationOnce(async (alias: string, value: string) => {
      expect(JSON.parse(h.store.get(SENTINEL)!).retired.alias).toBe(alias);
      h.native.set(alias, value);
      h.failWrite = SENTINEL;
    });
    await expect((await fresh()).loadWallet()).rejects.toThrow('injected write failure');
    expect(h.native.size).toBe(2);
    h.failWrite = '';
    await (await fresh()).deleteWalletFromDevice();
    expect(h.native.size).toBe(0);
  });

  it('allows the first Home read synchronously from the unlock notification', async () => {
    const w = await fresh();
    await w.restoreWallet(phrase, { replace: false });
    w.lockSession();
    let firstRead: Promise<string> | undefined;
    const stop = w.subscribeLock(() => {
      if (!w.sessionLocked()) firstRead = w.withWalletSession(async () => 'opened');
    });
    h.getSecret.mockRejectedValueOnce(new Error('cancelled'));
    await expect(w.unlockSession()).rejects.toThrow();
    expect(firstRead).toBeUndefined();
    await w.unlockSession();
    stop();
    await expect(firstRead).resolves.toBe('opened');
  });

  it('aborts before commit when the entry expires during the final storage check', async () => {
    const w = await fresh();
    let active = true;
    h.preview.mockImplementationOnce(async () => {
      h.hasWalletDatabase.mockImplementationOnce(() => { active = false; return false; });
      return { destroy: vi.fn() };
    });
    await expect(w.restoreWallet(phrase, { replace: false, active: () => active }))
      .rejects.toMatchObject({ name: 'UnlockCancelled' });
    expect(h.store.has(SENTINEL)).toBe(false);
    expect(h.store.has(candidate)).toBe(false);
    expect(h.native.size).toBe(0);
  });

  it('locks a restore backgrounded while the provider opens', async () => {
    const w = await fresh();
    h.openLocalStorage.mockImplementationOnce(async () => {
      w.lockSession();
      return { destroy: h.destroy };
    });
    await w.restoreWallet(phrase, { replace: false });
    await expect(w.loadWallet()).rejects.toThrow();
    await w.unlockSession();
    await w.loadWallet();
  });

  it('rejects publication if the handle vanishes while registering storage', async () => {
    const w = await fresh();
    h.openLocalStorage.mockImplementationOnce(async () => {
      h.native.clear();
      return { destroy: h.destroy };
    });
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
    expect(h.store.has(SENTINEL)).toBe(false);
    expect(h.store.has(candidate)).toBe(true);
    const expected = await w.restoreReference(phrase);
    await w.restoreWallet(phrase, { replace: false, expected });
    expect(await vaultRoot()).toBe(root);
  });

  it('resumes authenticated legacy migration after losing its journal', async () => {
    h.store.set(LEGACY_KEY, root);
    h.failWrite = SENTINEL;
    await expect((await fresh()).loadWallet()).rejects.toThrow();
    h.db = nodeSqliteDatabase();
    h.failWrite = '';
    const w = await fresh();
    h.authenticateAsync.mockResolvedValueOnce({ success: false });
    await expect(w.resumeRecovery()).rejects.toThrow();
    expect(h.store.get(LEGACY_KEY)).toBe(root);
    await w.resumeRecovery();
    expect(h.store.has(LEGACY_KEY)).toBe(false);
    expect(await vaultRoot()).toBe(root);
  });

  it('keeps the original key on legacy database conflict', async () => {
    h.store.set(LEGACY_KEY, root);
    h.migrateLegacyDatabase.mockRejectedValue(new Error('database conflict'));
    await expect((await fresh()).loadWallet()).rejects.toThrow('database conflict');
    expect(h.store.has(SENTINEL)).toBe(false);
    expect(h.store.get(LEGACY_KEY)).toBe(root);
  });

  it('refuses unbound or contradictory backup evidence', async () => {
    const w = await fresh();
    await w.restoreWallet(phrase, { replace: false });
    const job = vi.fn(async () => true);
    for (const flag of ['1', 'restored', 'quiz:main:' + identityOf(root)]) {
      h.store.set(CONFIRMED, flag);
      await expect(w.withWalletJob(job)).rejects.toThrow();
    }
    h.store.set(CONFIRMED, 'restored:test:' + identityOf(root));
    h.store.set('assert.restoredIdentity', identityOf('44'.repeat(32)));
    await expect(w.withWalletJob(job)).rejects.toThrow();
    expect(job).not.toHaveBeenCalled();
    await w.confirmBackupQuiz(() => true);
    expect(await w.withWalletJob(job)).toBe(true);
    expect(h.store.get(CONFIRMED)).toBe('quiz:test:' + identityOf(root));
  });

  it('does not let a second matching file override the last verified owner', async () => {
    await (await fresh()).loadOrCreateWallet();
    vi.stubEnv('EXPO_PUBLIC_ENABLE_WALLET_REPLACEMENT', '0');
    const ready = h.store.get('assert.walletReady.v1');
    h.store.delete(MARKER);
    h.store.delete(SENTINEL);
    h.native.clear();
    h.hasWalletDatabase.mockReturnValue(true);
    h.files.add(walletDatabaseName('test', identityOf(root)));
    h.probe.mockResolvedValue(undefined);
    const w = await fresh();
    await expect(w.restoreReference(phrase)).rejects.toMatchObject({ name: 'FileMismatch', lastOwner: ready?.slice(5) });
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
    expect(h.probe).not.toHaveBeenCalled();
    expect(h.files.size).toBe(2);
    expect(h.store.get('assert.walletReady.v1')).toBe(ready);
  });

  it.each(['assert.restoredIdentity', MARKER, 'assert.walletReady.v1'])(
    'offers explicit key-only repair after activation but before saving %s', async key => {
      h.failWrite = key;
      await expect((await fresh()).restoreWallet(phrase, { replace: false })).rejects.toThrow();
      h.failWrite = '';
      h.files.clear();
      const w = await fresh();
      await expect(w.resumeRecovery()).rejects.toThrow();
      const expected = await w.restoreReference(phrase);
      expect(expected.repair).toBe('committed-empty');
      await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
      await w.restoreWallet(phrase, { replace: false, expected });
      expect(await w.withWalletJob(async () => true)).toBe(true);
    });

  it('requires an empty decision even when only the public marker remains', async () => {
    h.store.set(MARKER, identityOf(root));
    const w = await fresh();
    const expected = await w.restoreReference(phrase);
    expect(expected.repair).toBe('empty');
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
    expect(h.files.size).toBe(0);
    await w.restoreWallet(phrase, { replace: false, expected });
    expect(h.files.size).toBe(1);
  });

  it('blocks stale cached jobs and closes the idle connection before authenticated repair', async () => {
    const w = await fresh();
    await w.restoreWallet(phrase, { replace: false });
    await w.loadWallet();
    h.files.clear();
    const work = vi.fn();
    await expect(w.withWalletJob(work)).rejects.toMatchObject({ name: 'RecordsMissing' });
    expect(work).not.toHaveBeenCalled();
    await w.restoreWallet(phrase, { replace: false, expected: await w.restoreReference(phrase) });
    expect(h.monitor).toContain('stop');
    expect(await w.withWalletJob(async () => true)).toBe(true);
  });

  it('checks registration on warm access and backup comparison', async () => {
    const w = await fresh();
    await w.restoreWallet(phrase, { replace: false });
    await w.loadWallet();
    h.store.set('assert.walletReady.v1', 'test:' + w.recoveryIdentity(other));
    await expect(w.withWalletJob(async () => true)).rejects.toThrow();
    await expect(w.backupReference()).rejects.toThrow();
  });

  it('rechecks the active key and file if both setup copies were lost just before registration', async () => {
    h.failWrite = 'assert.walletReady.v1';
    await expect((await fresh()).restoreWallet(phrase, { replace: false })).rejects.toThrow();
    h.failWrite = '';
    h.store.delete(candidate);
    h.store.delete('assert.vault.recoveryCopy');
    const w = await fresh();
    await w.resumeRecovery();
    expect(await w.withWalletJob(async () => true)).toBe(true);
  });

  it('repairs only the activated replacement with the earlier wallet file preserved', async () => {
    const w = await fresh();
    await w.restoreWallet(phrase, { replace: false });
    const expected = await w.restoreReference(other);
    h.failWrite = CONFIRMED;
    await expect(w.restoreWallet(other, { replace: true, expected })).rejects.toThrow();
    h.failWrite = '';
    h.files.delete(walletDatabaseName('test', w.recoveryIdentity(other)));
    const next = await fresh();
    const repair = await next.restoreReference(other);
    expect(repair.repair).toBe('committed-empty');
    await expect(next.restoreWallet(phrase, { replace: false, expected: repair })).rejects.toThrow();
    await next.restoreWallet(other, { replace: false, expected: repair });
    expect(h.files.has(walletDatabaseName('test', identityOf(root)))).toBe(true);
    expect(await next.withWalletJob(async () => true)).toBe(true);
  });

  it('requires matching words, a separate decision and a device check after interrupted registration loses its file', async () => {
    h.failWrite = CONFIRMED;
    await expect((await fresh()).restoreWallet(phrase, { replace: false })).rejects.toThrow();
    h.failWrite = '';
    h.files.clear();
    const w = await fresh();
    await expect(w.resumeRecovery()).rejects.toThrow();
    const expected = await w.restoreReference(phrase);
    expect(expected.repair).toBe('committed-empty');
    await expect(w.restoreWallet(other, { replace: false, expected })).rejects.toThrow();
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
    h.authenticateAsync.mockResolvedValueOnce({ success: false });
    await expect(w.restoreWallet(phrase, { replace: false, expected })).rejects.toThrow();
    expect(h.files.size).toBe(0);
    await w.restoreWallet(phrase, { replace: false, expected });
    expect((await w.loadWallet()).isNew).toBe(false);
  });

  it.each([false, true])('checks independent owner evidence when both setup copies disappear (conflict=%s)', async conflict => {
    h.failWrite = CONFIRMED;
    await expect((await fresh()).restoreWallet(phrase, { replace: false })).rejects.toThrow();
    h.failWrite = '';
    h.store.delete(candidate);
    h.store.delete('assert.vault.recoveryCopy');
    const w = await fresh();
    if (conflict) {
      h.store.set('assert.walletReady.v1', 'test:' + w.recoveryIdentity(other));
      await expect(w.resumeRecovery()).rejects.toThrow();
      expect(h.store.has(CONFIRMED)).toBe(false);
    } else {
      await w.resumeRecovery();
      expect(await vaultRoot()).toBe(root);
      expect(h.store.get(CONFIRMED)).toBe('restored:test:' + identityOf(root));
    }
  });

  it('finishes a registered first creation with both staging copies missing without marking it backed up', async () => {
    h.afterWrite = 'assert.walletReady.v1';
    await expect((await fresh()).loadOrCreateWallet()).rejects.toThrow();
    h.afterWrite = '';
    h.store.delete(candidate);
    h.store.delete('assert.vault.recoveryCopy');
    const w = await fresh();
    await w.resumeRecovery();
    expect((await w.loadWallet()).isNew).toBe(false);
    expect(h.store.has(CONFIRMED)).toBe(false);
    expect(h.store.has('assert.restoredIdentity')).toBe(false);
  });

  it('keeps the existing database requirement through the protection prompt', async () => {
    const w = await fresh();
    const name = walletDatabaseName('test', identityOf(root));
    h.files.add(name);
    h.putSecret.mockImplementationOnce(async (alias: string, value: string) => {
      h.native.set(alias, value);
      h.files.clear();
    });
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
    expect(h.files.size).toBe(0);
    expect(h.store.has(MARKER)).toBe(false);
  });

  it('can set aside a first setup file only before handoff and after authentication', async () => {
    h.failWrite = 'assert.walletReady.v1';
    await expect((await fresh()).loadOrCreateWallet()).rejects.toThrow();
    h.failWrite = '';
    h.native.clear();
    h.hasWalletDatabase.mockImplementation(() => h.files.size > 0);
    const w = await fresh();
    h.store.set(CONFIRMED, '1');
    expect(await w.canCancelSetup()).toBe(false);
    h.store.delete(CONFIRMED);
    expect(await w.canCancelSetup()).toBe(true);
    h.authenticateAsync.mockResolvedValueOnce({ success: false });
    await expect(w.cancelSetup()).rejects.toThrow();
    expect(h.files.size).toBe(1);
    await w.cancelSetup();
    expect(h.files.size).toBe(0);
    expect(h.calls).not.toContain('delete dbs test');
    expect(await w.walletPresent()).toBe(false);
  });

  it.each(['registration', 'marker and handle'])('does not silently start empty after losing records and %s', async loss => {
    await (await fresh()).restoreWallet(phrase, { replace: false });
    h.files.clear();
    if (loss === 'registration') h.store.delete('assert.walletReady.v1');
    else {
      h.store.delete(MARKER);
      h.store.delete(SENTINEL);
      h.native.clear();
    }
    const w = await fresh();
    await expect(w.loadWallet()).rejects.toThrow();
    const expected = await w.restoreReference(phrase);
    expect(expected.repair).toBe('empty');
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
    await w.restoreWallet(phrase, { replace: false, expected });
    expect(await vaultRoot()).toBe(root);
  });

  it('keeps new issuance paused if an import receipt survives missing or conflicting digital ID history', async () => {
    const w = await fresh();
    await w.restoreWallet(phrase, { replace: false });
    await w.loadWallet();
    const db = await w.activeDidStorage();
    const store = await (await import('./didStore')).didStoreForWallet();
    await db.setKeyValue('assert.identityImport.v1', 'local:fixture');
    await expect(store.load()).resolves.toBeNull();
    await db.setKeyValue('assert.identityImport.v1', 'did:fixture');
    await expect(store.load()).rejects.toMatchObject({ name: 'DidHistoryPending' });
    await db.setKeyValue('assert.identityProof.v1', '{}');
    db.hasDidActions = async () => true;
    await expect(store.load()).rejects.toMatchObject({ name: 'DidHistoryPending' });
  });

  it('binds identity file access to the open wallet, a fresh unlock and the initiating screen', async () => {
    const w = await fresh();
    await w.restoreWallet(phrase, { replace: false });
    const { wallet } = await w.loadWallet();
    const db = await w.activeDidStorage();
    const work = vi.fn(async () => 'checked');
    await expect(w.withIdentityRecords('Check', () => false, work)).rejects.toThrow();
    await w.withWalletSession(async () => {
      await expect(w.withIdentityRecords('Check', () => true, work)).rejects.toThrow();
    });
    expect(work).not.toHaveBeenCalled();
    h.getSecret.mockClear();
    await expect(w.withIdentityRecords('Check', () => true, work)).resolves.toBe('checked');
    expect(h.getSecret).toHaveBeenCalled();
    expect(work).toHaveBeenCalledWith(wallet, db, expect.any(Function));
    let live = true;
    await expect(w.withIdentityRecords('Check', () => live, async (_wallet, _db, active) => {
      live = false;
      expect(active()).toBe(false);
      return 'stale';
    })).rejects.toThrow();
  });

  it('stops first-ID setup when missing records hide incomplete action history', async () => {
    const w = await fresh();
    await w.restoreWallet(phrase, { replace: false });
    await w.loadWallet();
    const db = await w.activeDidStorage();
    db.hasDidActions = async () => true;
    db.didHistory = async () => { throw Object.assign(new Error(), { name: 'DidHistoryPending' }); };
    const store = await (await import('./didStore')).didStoreForWallet();
    await expect(store.load()).rejects.toMatchObject({ name: 'DidHistoryPending' });
  });

  it('keeps an unresolved sealed issuance paused after deliberate empty recovery', async () => {
    const w = await fresh();
    await w.restoreWallet(phrase, { replace: false });
    await w.loadWallet();
    const { didStoreForWallet } = await import('./didStore');
    await (await didStoreForWallet()).save({ stage: 'issuance-pending', description: 'reserved' });
    h.files.clear();
    const next = await fresh();
    await next.restoreWallet(phrase, { replace: false, expected: await next.restoreReference(phrase) });
    await next.loadWallet();
    const store = await (await import('./didStore')).didStoreForWallet();
    await expect(store.load()).rejects.toMatchObject({ name: 'DidHistoryPending' });
  });

  it('requires a separate decision and authentication after a ready database disappears', async () => {
    await (await fresh()).restoreWallet(phrase, { replace: false });
    h.files.clear();
    const w = await fresh();
    await expect(w.loadWallet()).rejects.toMatchObject({ name: 'RecordsMissing' });
    const expected = await w.restoreReference(phrase);
    expect(expected.repair).toBe('empty');
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
    h.authenticateAsync.mockResolvedValueOnce({ success: false });
    await expect(w.restoreWallet(phrase, { replace: false, expected })).rejects.toThrow();
    expect(h.files.size).toBe(0);
    await w.restoreWallet(phrase, { replace: false, expected });
    expect((await w.loadWallet()).isNew).toBe(false);
  });

  it.each([SENTINEL, MARKER, CONFIRMED])('recovers a lost candidate around %s using the independent copy', async key => {
    h.failWrite = key;
    await expect((await fresh()).restoreWallet(phrase, { replace: false })).rejects.toThrow();
    h.failWrite = '';
    h.store.delete(candidate);
    const w = await fresh();
    await w.resumeRecovery();
    expect(await vaultRoot()).toBe(root);
    expect(h.store.has('assert.vault.recoveryCopy')).toBe(false);
  });

  it('matches orphaned words after losing both the primary candidate and the journal', async () => {
    h.failWrite = SENTINEL;
    await expect((await fresh()).restoreWallet(phrase, { replace: false })).rejects.toThrow();
    h.failWrite = '';
    h.store.delete(candidate);
    h.db = nodeSqliteDatabase();
    const w = await fresh();
    await expect(w.resumeRecovery()).rejects.toThrow();
    const expected = await w.restoreReference(phrase);
    expect(expected.repair).toBe('orphan');
    await w.restoreWallet(phrase, { replace: false, expected });
    await w.deleteWalletFromDevice();
    expect(h.native.size).toBe(0);
  });

  it('checks a private database copy when both marker and local key are missing', async () => {
    await (await fresh()).restoreWallet(phrase, { replace: false });
    h.store.delete(MARKER);
    h.native.clear();
    const w = await fresh();
    await expect(w.restoreReference(phrase)).rejects.toThrow();
    h.probe.mockResolvedValue(undefined);
    const expected = await w.restoreReference(phrase);
    expect(expected.repair).toBe('marker');
    await w.restoreWallet(phrase, { replace: false, expected });
    expect(await vaultRoot()).toBe(root);
    expect(h.store.get(MARKER)).toBe(identityOf(root));
  });

  it('keeps failed creation journaled until registration succeeds', async () => {
    h.creation.mockRejectedValueOnce(new Error('interrupted'));
    await expect((await fresh()).loadOrCreateWallet()).rejects.toThrow();
    expect(h.store.has(candidate)).toBe(true);
    expect(h.files.size).toBe(0);
    await (await fresh()).resumeRecovery();
    expect(h.files.size).toBe(1);
    expect(h.store.has(candidate)).toBe(false);
  });

  it('allows authenticated discard after losing protection before first registration, even after practice', async () => {
    h.store.set('assert.practice.v1', '{}');
    h.creation.mockImplementationOnce(async () => {
      h.native.clear();
      return { destroy: vi.fn() };
    });
    await expect((await fresh()).loadOrCreateWallet()).rejects.toThrow();
    expect(h.store.has(MARKER)).toBe(true);
    expect(h.files.size).toBe(0);
    const w = await fresh();
    expect(await w.canCancelSetup()).toBe(true);
    await w.cancelSetup();
    expect(await w.walletPresent()).toBe(false);
  });

  it('allows another first prompt when cancellation in background left no wallet', async () => {
    const w = await fresh();
    h.putSecret.mockImplementationOnce(async () => {
      w.lockSession();
      throw new Error('cancelled');
    });
    await expect(w.loadOrCreateWallet()).rejects.toThrow();
    expect(w.sessionLocked()).toBe(false);
    expect((await w.loadOrCreateWallet()).isNew).toBe(true);
  });

  it('checks previous storage before discarding an intact replacement candidate', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    h.failWrite = SENTINEL;
    await expect(w.restoreWallet(phrase, { replace: true, expected: await w.restoreReference() })).rejects.toThrow();
    h.failWrite = '';
    const next = await fresh();
    h.inspectDestination.mockRejectedValueOnce(new Error('broken'));
    await expect(next.cancelSetup()).rejects.toThrow();
    expect(h.store.has(candidate)).toBe(true);
    expect(h.native.size).toBe(2);
  });

  it('permits a restart only with proof of unused first creation and renewed consent', async () => {
    h.failWrite = MARKER;
    await expect((await fresh()).loadOrCreateWallet()).rejects.toThrow();
    h.failWrite = '';
    h.native.clear();
    const w = await fresh();
    await expect(w.resumeRecovery()).rejects.toThrow();
    expect(h.store.has(SENTINEL)).toBe(true);
    h.hasWalletDatabase.mockReturnValue(true);
    expect(await w.canCancelSetup()).toBe(false);
    h.hasWalletDatabase.mockReturnValue(false);
    h.authenticateAsync.mockResolvedValueOnce({ success: false });
    await expect(w.cancelSetup()).rejects.toThrow();
    expect(h.store.has(SENTINEL)).toBe(true);
    h.stuck.set(candidate, 10);
    await expect(w.cancelSetup()).rejects.toThrow();
    h.stuck.clear();
    const restarted = await fresh();
    await restarted.resumeRecovery();
    expect(await restarted.walletPresent()).toBe(false);
    expect((await restarted.loadOrCreateWallet()).isNew).toBe(true);
  });

  it('returns to an independently recorded previous generation only after checking its key and database', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const before = h.store.get(SENTINEL);
    h.failWrite = SENTINEL;
    await expect(w.restoreWallet(phrase, { replace: true, expected: await w.restoreReference() })).rejects.toThrow();
    h.failWrite = '';
    h.store.delete(candidate);
    h.store.delete('assert.vault.recoveryCopy');
    const restarted = await fresh();
    await expect(restarted.resumeRecovery()).rejects.toThrow();
    expect(await restarted.canCancelSetup()).toBe(true);
    h.inspectDestination.mockResolvedValueOnce(false);
    await expect(restarted.cancelSetup()).rejects.toThrow();
    expect(h.native.size).toBe(2);
    await restarted.cancelSetup();
    expect(h.store.get(SENTINEL)).toBe(before);
    expect(h.native.size).toBe(1);
    expect((await restarted.loadWallet()).isNew).toBe(false);
  });

  it('can abandon a failed restore on an otherwise empty device before publication', async () => {
    const w = await fresh();
    h.openLocalStorage.mockRejectedValue(new Error('registration failed'));
    await expect(w.restoreWallet(phrase, { replace: false })).rejects.toThrow();
    expect(await w.canCancelSetup()).toBe(true);
    await w.cancelSetup();
    expect(await w.walletPresent()).toBe(false);
    expect(h.native.size).toBe(0);
  });

  it('retains the previous key when both the journal and a verified destination disappear before retirement', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    h.inspectDestination.mockResolvedValue(true);
    h.afterWrite = CONFIRMED;
    await expect(w.restoreWallet(phrase, { replace: true, expected: await w.restoreReference() })).rejects.toThrow();
    h.afterWrite = '';
    h.db = nodeSqliteDatabase();
    h.inspectDestination.mockResolvedValue(false);
    const next = await fresh();
    await expect(next.resumeRecovery()).rejects.toThrow();
    expect(h.store.has(candidate)).toBe(true);
    expect(h.native.size).toBe(2);
    h.inspectDestination.mockResolvedValue(true);
    await next.resumeRecovery();
    expect(h.native.size).toBe(1);
    expect(await vaultRoot()).toBe(root);
  });

  it('finishes retirement if the journal disappears after backup status is written', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    h.afterWrite = CONFIRMED;
    await expect(w.restoreWallet(phrase, { replace: true, expected: await w.restoreReference() })).rejects.toThrow();
    h.afterWrite = '';
    h.db = nodeSqliteDatabase();
    const next = await fresh();
    await next.resumeRecovery();
    expect(h.store.has(candidate)).toBe(false);
    expect(h.native.size).toBe(1);
    await next.deleteWalletFromDevice();
    expect(h.native.size).toBe(0);
  });

  it('allows explicit authenticated restart only before a new wallet was activated or used', async () => {
    const w = await fresh();
    h.failWrite = SENTINEL;
    await expect(w.loadOrCreateWallet()).rejects.toThrow();
    h.failWrite = '';
    h.native.clear();
    const next = await fresh();
    await expect(next.resumeRecovery()).rejects.toThrow();
    h.hasWalletDatabase.mockReturnValue(true);
    expect(await next.canCancelSetup()).toBe(false);
    h.hasWalletDatabase.mockReturnValue(false);
    h.authenticateAsync.mockResolvedValueOnce({ success: false });
    await expect(next.cancelSetup()).rejects.toThrow();
    expect(h.store.has(candidate)).toBe(true);
    await next.cancelSetup();
    expect(await next.walletPresent()).toBe(false);
    expect((await next.loadOrCreateWallet()).isNew).toBe(true);
    await expect(next.cancelSetup()).rejects.toThrow();
  });

  it('recovers a lost migration handle from an authenticated matching legacy record', async () => {
    h.store.set(LEGACY_KEY, root);
    h.failWrite = SENTINEL;
    await expect((await fresh()).loadWallet()).rejects.toThrow();
    h.failWrite = '';
    h.native.clear();
    const next = await fresh();
    h.authenticateAsync.mockResolvedValueOnce({ success: false });
    await expect(next.resumeRecovery()).rejects.toThrow();
    expect(h.store.get(LEGACY_KEY)).toBe(root);
    await next.resumeRecovery();
    expect(h.store.has(LEGACY_KEY)).toBe(false);
    expect(await vaultRoot()).toBe(root);
  });

  it('upgrades a replayed stage on first open when stronger protection is available', async () => {
    h.level = 'degraded';
    h.failWrite = MARKER;
    await expect((await fresh()).loadOrCreateWallet(true)).rejects.toThrow();
    h.failWrite = '';
    h.level = 'protected';
    await (await fresh()).loadWallet();
    expect(JSON.parse(h.store.get(SENTINEL)!).policy).toBe('protected');
  });
});

describe('assisted test wallets', () => {
  it('requires a separate opt-in, a protected test wallet and an empty destination', async () => {
    const w = await fresh();
    const pilot = await import('./pilot');
    const { askHelper, helpPilot, readPilot } = await import('../recovery/assistedPilot');
    const a = PrivateKey.fromRandom(), b = PrivateKey.fromRandom();
    const first = a.toPublicKey().toString(), second = b.toPublicKey().toString();
    const live = () => true;
    const dev = globalThis as { __DEV__?: boolean };
    try {
      vi.stubEnv('EXPO_PUBLIC_ASSISTED_PILOT', '1');
      await expect(pilot.invitation(live)).rejects.toThrow();
      dev.__DEV__ = true;
      vi.stubEnv('EXPO_PUBLIC_CHAIN', 'main');
      await expect(pilot.invitation(live)).rejects.toThrow();
      vi.stubEnv('EXPO_PUBLIC_CHAIN', 'test');
      vi.stubEnv('EXPO_PUBLIC_ASSISTED_PILOT', '0');
      await expect(pilot.invitation(live)).rejects.toThrow();
      vi.stubEnv('EXPO_PUBLIC_ASSISTED_PILOT', '1');
      h.level = 'degraded';
      await expect(pilot.invitation(live)).rejects.toThrow();
      h.level = 'protected';
      await w.loadOrCreateWallet();
      await expect(pilot.makeCard(first, second, live)).rejects.toThrow();
      await w.confirmBackupQuiz(live);
      const card = await pilot.makeCard(first, second, live);
      const owner = h.store.get(MARKER);
      expect(readPilot(card).wallet).toBe(owner);
      const request = askHelper(card, 0, Date.now());
      const reply = await helpPilot(request.request, a.toHex(), Date.now());
      await expect(pilot.recoverPilot(request, reply, live)).rejects.toThrow();
      expect(h.store.get(MARKER)).toBe(owner);

      // Simulate a clean installation with independent vault, journal and storage.
      h.db = nodeSqliteDatabase();
      h.store.clear();
      h.native.clear();
      h.files.clear();
      await fresh();
      const receiver = await import('./pilot');
      await expect(receiver.recoverPilot(request, reply, () => false)).rejects.toThrow();
      expect(h.store.has(MARKER)).toBe(false);
      await receiver.recoverPilot(request, reply, live);
      expect(h.store.get(MARKER)).toBe(owner);
      expect(identityOf(await vaultRoot())).toBe(owner);
    } finally { dev.__DEV__ = false; vi.unstubAllEnvs(); }
  });

  it('retains a device-bound helper across invites and makes forgetting it explicit', async () => {
    await fresh();
    const pilot = await import('./pilot');
    const { readInvite, pilotCard, askHelper } = await import('../recovery/assistedPilot');
    const live = () => true;
    const dev = globalThis as { __DEV__?: boolean };
    try {
      vi.stubEnv('EXPO_PUBLIC_ASSISTED_PILOT', '1');
      dev.__DEV__ = true;
      const { helper } = readInvite(await pilot.invitation(live), Date.now());
      expect(readInvite(await pilot.invitation(live), Date.now()).helper).toBe(helper);
      const root = PrivateKey.fromRandom().toHex().padStart(64, '0');
      const card = await pilotCard(root, helper, PrivateKey.fromRandom().toPublicKey().toString());
      const session = askHelper(card, 0, Date.now());
      expect(await session.recover(await pilot.approve(session.request, live), Date.now())).toBe(root);
      await pilot.forgetHelper(live);
      await expect(pilot.approve(session.request, live)).rejects.toThrow();
      expect(h.native.size).toBe(0);
    } finally { dev.__DEV__ = false; vi.unstubAllEnvs(); }
  });
});
