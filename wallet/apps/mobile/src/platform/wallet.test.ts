import { PrivateKey } from '@bsv/sdk';
import { phraseToRootKey, rootKeyToPhrase } from 'identity-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { walletDatabaseKey, walletDatabaseName } from '../secrets/dbKey';

const h = vi.hoisted(() => ({
  store: new Map<string, string>(),
  native: new Map<string, string>(),
  level: 'protected' as 'protected' | 'degraded' | 'none',
  calls: [] as string[],
  stuck: new Map<string, number>(),
  getSecret: vi.fn(),
  putSecret: vi.fn(),
  authenticateAsync: vi.fn(),
  monitor: [] as string[],
  openLocalStorage: vi.fn(),
  destroy: vi.fn(),
  deleteDatabaseAsync: vi.fn(),
  migrateLegacyDatabase: vi.fn(),
  builds: 0,
}));

vi.mock('expo-secure-store', () => ({
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 'passcode',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afu',
  getItemAsync: async (k: string) => h.store.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void h.store.set(k, v),
  deleteItemAsync: async (k: string) => {
    h.calls.push(`delete ${k}`);
    const n = h.stuck.get(k) ?? 0;
    if (n > 0) h.stuck.set(k, n - 1);
    else h.store.delete(k);
  },
}));

vi.mock('expo-local-authentication', () => ({ authenticateAsync: h.authenticateAsync }));

vi.mock('../../modules/assert-keystore', () => ({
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
  openLocalStorage: h.openLocalStorage,
}));

vi.mock('../storage/legacyDb', () => ({ migrateLegacyDatabase: h.migrateLegacyDatabase }));

vi.mock('../storage/walletFiles', () => ({
  deleteWalletDatabases: async (chain: string) => void h.calls.push(`delete dbs ${chain}`),
}));

vi.mock('../identity/portrait', () => ({
  deletePortrait: async () => void h.calls.push('delete portrait'),
}));

vi.mock('../face/faceCheckStore', () => ({
  deleteFaceCheck: async () => void h.calls.push('delete face check'),
}));

vi.mock('expo-sqlite', () => ({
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
  h.store.clear();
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
  h.openLocalStorage.mockReset().mockResolvedValue({ destroy: h.destroy });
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

  it('an interrupted create (envelope written, no sentinel) creates cleanly on the next try', async () => {
    h.store.set('assert.rootKeyEnvelope', '{"v":1}');
    const w = await fresh();
    const { isNew } = await w.loadOrCreateWallet();
    expect(isNew).toBe(true);
    expect(h.store.get(MARKER)).toBe(identityOf(await vaultRoot()));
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
    expect(await w.wasRestored()).toBe(false);
  });

  it('forgets rehearsal data and restoration history with the wallet', async () => {
    const w = await fresh();
    await w.restoreWallet(PHRASE, { replace: false });
    expect(await w.wasRestored()).toBe(true);
    h.store.set('assert.practice.v1', '{}');
    await w.deleteWalletFromDevice();
    expect(await w.wasRestored()).toBe(false);
    expect(h.store.has('assert.practice.v1')).toBe(false);
  });

  it('restores on a fresh phone, confirmed, with the marker set', async () => {
    const w = await fresh();
    await w.restoreWallet(PHRASE, { replace: false });
    expect(await vaultRoot()).toBe(ROOT);
    expect(h.store.get(MARKER)).toBe(identityOf(ROOT));
    expect(h.store.get(CONFIRMED)).toBe('1');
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
    await w.restoreWallet(PHRASE, { replace: true });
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
    await expect(w.restoreWallet(PHRASE, { replace: true })).rejects.toThrow('Unlock was cancelled or did not succeed.');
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
    await expect(w.restoreWallet(PHRASE, { replace: true })).rejects.toThrow();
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

  it('a vault with no marker is an interrupted delete or create: restore goes ahead without replace', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    h.store.delete(MARKER);
    const w = await fresh();
    await w.restoreWallet(PHRASE, { replace: false });
    expect(await vaultRoot()).toBe(ROOT);
  });

  it('a known different wallet is not marked unknown', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    const w = await fresh();
    await expect(w.restoreWallet(PHRASE, { replace: false })).rejects.toMatchObject({ name: 'DifferentWallet', unknown: false });
  });

  it('a restore whose wallet then fails to open still resolves, and Home opens it later', async () => {
    h.openLocalStorage.mockRejectedValueOnce(new Error('storage down'));
    const w = await fresh();
    await w.restoreWallet(PHRASE, { replace: false });
    expect(await vaultRoot()).toBe(ROOT);
    expect(h.store.get(MARKER)).toBe(identityOf(ROOT));
    await expect(w.loadWallet()).rejects.toThrow('storage down');
    await expect(w.loadWallet()).resolves.toBeDefined();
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
    expect(h.openLocalStorage).toHaveBeenCalledWith('test', identityOf(root), expect.anything(), walletDatabaseKey(root));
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
    await w.restoreWallet(rootKeyToPhrase('44'.repeat(32)), { replace: true });
    expect(h.monitor).toEqual(['start', 'stop', 'close db']);
  });
});

describe('backup phrase in memory', () => {
  it('holds the new key as its phrase; forget drops it and the next reveal rechecks every time', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const held = w.heldBackupPhrase();
    expect(held).not.toBeNull();
    expect(phraseToRootKey(held as string)).toBe(await vaultRoot());

    w.forgetBackupPhrase();
    expect(w.heldBackupPhrase()).toBeNull();
    h.getSecret.mockClear();
    expect(await w.revealBackupPhrase()).toBe(held);
    expect(await w.revealBackupPhrase()).toBe(held);
    expect(h.getSecret.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('showing the phrase before the wallet was unlocked in this process asks once, not twice', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    const phrase = w0.heldBackupPhrase();
    h.store.set(CONFIRMED, '1');
    const w = await fresh();
    h.getSecret.mockClear();
    expect(await w.revealBackupPhrase()).toBe(phrase);
    expect(h.getSecret).toHaveBeenCalledTimes(1);
  });

  it('on a degraded phone, showing the phrase before unlock asks the app check once', async () => {
    h.level = 'degraded';
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    h.store.set(CONFIRMED, '1');
    const w = await fresh();
    h.authenticateAsync.mockClear();
    await w.revealBackupPhrase();
    expect(h.authenticateAsync).toHaveBeenCalledTimes(1);
  });

  it('an existing, confirmed wallet holds no phrase', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    h.store.set(CONFIRMED, '1');
    const w = await fresh();
    await w.loadWallet();
    expect(w.heldBackupPhrase()).toBeNull();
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
    expect(w.heldBackupPhrase()).toBeNull();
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
    await w.loadOrCreateWallet();
    h.store.set(CONFIRMED, '1');
    w.forgetBackupPhrase();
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

  it('an interrupted delete (marker gone, sentinel and sealed key left) is no wallet: create makes a new one', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    const old = await vaultRoot();
    h.store.delete(MARKER);
    const w = await fresh();
    expect((await w.loadOrCreateWallet()).isNew).toBe(true);
    expect(await vaultRoot()).not.toBe(old);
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
    await expect(w.loadWallet()).rejects.toMatchObject({ name: 'DeleteIncomplete' });
  });

  it('a plain legacy key that survives its delete fails the restore', async () => {
    h.store.set(LEGACY_KEY, ROOT);
    h.store.set(MARKER, '1');
    h.stuck.set(LEGACY_KEY, 9);
    const w = await fresh();
    await expect(w.restoreWallet(PHRASE, { replace: false })).rejects.toMatchObject({ name: 'DeleteIncomplete' });
  });

  it('an interrupted delete (sentinel and KEK left, envelope and marker gone) is no wallet, not a lost key', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    h.store.delete(MARKER);
    h.store.delete('assert.rootKeyEnvelope');
    const w = await fresh();
    await w.restoreWallet(PHRASE, { replace: false });
    expect(await vaultRoot()).toBe(ROOT);
  });

  it('an interrupted delete lets onboarding create a new wallet', async () => {
    const w0 = await fresh();
    await w0.loadOrCreateWallet();
    h.store.delete(MARKER);
    h.store.delete('assert.rootKeyEnvelope');
    const w = await fresh();
    expect((await w.loadOrCreateWallet()).isNew).toBe(true);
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
