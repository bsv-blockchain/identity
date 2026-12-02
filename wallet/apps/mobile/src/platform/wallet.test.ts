import { beforeEach, describe, expect, it, vi } from 'vitest';
import { phraseToRootKey } from 'identity-core';

const h = vi.hoisted(() => ({
  store: new Map<string, string>(),
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
  authenticateAsync: vi.fn(),
  makeAvailable: vi.fn(),
  openLocalStorage: vi.fn(),
  destroy: vi.fn(),
  deleteDatabaseAsync: vi.fn(),
  clientUrls: [] as string[],
  builds: 0,
}));

vi.mock('expo-secure-store', () => ({
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 'passcode',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afu',
  getItemAsync: h.getItemAsync,
  setItemAsync: h.setItemAsync,
  deleteItemAsync: h.deleteItemAsync,
}));

vi.mock('expo-local-authentication', () => ({ authenticateAsync: h.authenticateAsync }));

vi.mock('@bsv/wallet-toolbox-mobile', () => {
  class WalletStorageManager {
    constructor(public identityKey: string) {}
    async addWalletStorageProvider() {}
  }
  class WalletSigner {}
  class Services {}
  class Wallet {
    constructor() { h.builds++; }
  }
  class StorageClient {
    constructor(_w: unknown, url: string) { h.clientUrls.push(url); }
    makeAvailable() { return h.makeAvailable(); }
  }
  return { Wallet, WalletSigner, WalletStorageManager, Services, StorageClient };
});

vi.mock('../storage/local', () => ({
  localDatabaseName: (chain: string) => `assert-wallet-${chain}.db`,
  openLocalStorage: h.openLocalStorage,
}));

vi.mock('expo-sqlite', () => ({ deleteDatabaseAsync: h.deleteDatabaseAsync }));

const KEY = 'assert.rootKey';
const STORAGE = 'assert.walletStorage';
const MARKER = 'assert.rootKeyPresent';
const CONFIRMED = 'assert.backupConfirmed';

async function fresh() {
  vi.resetModules();
  return import('./wallet');
}

function writes(key: string) {
  return h.setItemAsync.mock.calls.filter(([k]) => k === key);
}

beforeEach(() => {
  h.store.clear();
  h.builds = 0;
  h.getItemAsync.mockReset().mockImplementation(async (k: string) => h.store.get(k) ?? null);
  h.setItemAsync.mockReset().mockImplementation(async (k: string, v: string) => { h.store.set(k, v); });
  h.deleteItemAsync.mockReset().mockImplementation(async (k: string) => { h.store.delete(k); });
  h.authenticateAsync.mockReset().mockResolvedValue({ success: true });
  h.makeAvailable.mockReset().mockResolvedValue({});
  h.destroy.mockReset().mockResolvedValue(undefined);
  h.openLocalStorage.mockReset().mockResolvedValue({ destroy: h.destroy });
  h.deleteDatabaseAsync.mockReset().mockResolvedValue(undefined);
  h.clientUrls = [];
  process.env.EXPO_PUBLIC_WALLET_STORAGE_URL = 'https://storage.test';
  delete process.env.EXPO_PUBLIC_CHAIN;
});

describe('wallet root key', () => {
  it('creates a key once on a fresh phone, with the marker, and authenticates first', async () => {
    const w = await fresh();
    const { isNew } = await w.loadOrCreateWallet();
    expect(isNew).toBe(true);
    expect(h.authenticateAsync).toHaveBeenCalledWith(expect.objectContaining({ disableDeviceFallback: false }));
    expect(writes(KEY)).toHaveLength(1);
    expect(writes(KEY)[0]?.[2]).toEqual({ keychainAccessible: 'passcode' });
    expect(writes(MARKER)[0]?.[2]).toEqual({ keychainAccessible: 'afu' });
  });

  it('marker set but key gone: throws and never creates', async () => {
    h.store.set(MARKER, '1');
    const w = await fresh();
    await expect(w.loadOrCreateWallet()).rejects.toThrow(/recovery phrase/);
    expect(writes(KEY)).toHaveLength(0);
  });

  it('a rejected keychain read never falls through to create', async () => {
    h.getItemAsync.mockImplementation(async (k: string) => {
      if (k === KEY) throw new Error('keychain locked');
      return h.store.get(k) ?? null;
    });
    const w = await fresh();
    await expect(w.loadOrCreateWallet()).rejects.toThrow('keychain locked');
    expect(h.setItemAsync).not.toHaveBeenCalled();
  });

  it('failed unlock: no keychain access at all', async () => {
    h.authenticateAsync.mockResolvedValue({ success: false, error: 'user_cancel' });
    const w = await fresh();
    await expect(w.loadOrCreateWallet()).rejects.toThrow();
    expect(h.getItemAsync).not.toHaveBeenCalled();
    expect(h.setItemAsync).not.toHaveBeenCalled();
  });

  it.each(['passcode_not_set', 'not_enrolled'])('unlock fails with %s: tells the user to set a screen lock', async (error) => {
    h.authenticateAsync.mockResolvedValue({ success: false, error });
    const w = await fresh();
    await expect(w.loadOrCreateWallet()).rejects.toThrow(/screen lock/);
    expect(h.getItemAsync).not.toHaveBeenCalled();
  });

  it('cancelled unlock keeps the cancel message', async () => {
    h.authenticateAsync.mockResolvedValue({ success: false, error: 'user_cancel' });
    const w = await fresh();
    await expect(w.loadOrCreateWallet()).rejects.toThrow('Unlock was cancelled or did not succeed.');
  });

  it('concurrent calls: one build, one key', async () => {
    const w = await fresh();
    const [a, b, c] = await Promise.all([w.loadOrCreateWallet(), w.loadOrCreateWallet(), w.loadWallet()]);
    expect(a.wallet).toBe(b.wallet);
    expect(b.wallet).toBe(c.wallet);
    expect(h.builds).toBe(1);
    expect(writes(KEY)).toHaveLength(1);
  });

  it('failed build is not cached, and the retry reuses the stored key', async () => {
    h.makeAvailable.mockRejectedValueOnce(new Error('storage down'));
    const w = await fresh();
    await expect(w.loadOrCreateWallet()).rejects.toThrow('storage down');
    const stored = h.store.get(KEY);
    expect(stored).toMatch(/^[0-9a-f]{64}$/);
    const { isNew } = await w.loadOrCreateWallet();
    expect(isNew).toBe(false);
    expect(writes(KEY)).toHaveLength(1);
    expect(h.store.get(KEY)).toBe(stored);
  });

  it('loadWallet never creates a key', async () => {
    const w = await fresh();
    await expect(w.loadWallet()).rejects.toThrow(/no wallet/);
    expect(h.setItemAsync).not.toHaveBeenCalled();
  });

});

describe('wallet storage', () => {
  it('uses the build storage URL when nothing is chosen', async () => {
    const w = await fresh();
    const { storage } = await w.loadOrCreateWallet();
    expect(storage).toEqual({ kind: 'remote', url: 'https://storage.test' });
    expect(h.clientUrls).toEqual(['https://storage.test']);
    expect(h.openLocalStorage).not.toHaveBeenCalled();
  });

  it('keeps the data on this phone when the build has no storage URL', async () => {
    delete process.env.EXPO_PUBLIC_WALLET_STORAGE_URL;
    const w = await fresh();
    const { storage } = await w.loadOrCreateWallet();
    expect(storage).toEqual({ kind: 'local' });
    expect(h.openLocalStorage).toHaveBeenCalledTimes(1);
    expect(h.clientUrls).toEqual([]);
  });

  it('a stored choice wins over the build URL', async () => {
    h.store.set(STORAGE, 'local');
    const w = await fresh();
    expect((await w.loadOrCreateWallet()).storage).toEqual({ kind: 'local' });
    expect(h.clientUrls).toEqual([]);
  });

  it('switching opens the wallet on the new storage, then saves the choice and closes the old local one', async () => {
    h.store.set(STORAGE, 'local');
    const w = await fresh();
    const before = await w.loadOrCreateWallet();
    h.authenticateAsync.mockClear();

    await w.switchStorage({ kind: 'remote', url: 'http://localhost:8098' });
    expect(h.authenticateAsync).toHaveBeenCalledTimes(1);
    expect(h.store.get(STORAGE)).toBe('http://localhost:8098');
    expect(h.destroy).toHaveBeenCalledTimes(1);
    const after = await w.loadWallet();
    expect(after.storage).toEqual({ kind: 'remote', url: 'http://localhost:8098' });
    expect(after.wallet).not.toBe(before.wallet);
  });

  it('a switch that cannot reach the new storage keeps the old wallet and choice', async () => {
    h.store.set(STORAGE, 'local');
    const w = await fresh();
    const before = await w.loadOrCreateWallet();
    h.makeAvailable.mockRejectedValueOnce(new Error('storage down'));

    await expect(w.switchStorage({ kind: 'remote', url: 'https://down.example' })).rejects.toThrow('storage down');
    expect(h.store.get(STORAGE)).toBe('local');
    expect(h.destroy).not.toHaveBeenCalled();
    expect((await w.loadWallet()).wallet).toBe(before.wallet);
  });

  it('switching never creates a wallet', async () => {
    const w = await fresh();
    await expect(w.switchStorage({ kind: 'local' })).rejects.toThrow(/no wallet/);
    expect(h.store.has(STORAGE)).toBe(false);
  });
});

describe('backup phrase in memory', () => {
  it('holds the new key as its phrase; forget drops it and the next reveal authenticates and re-reads', async () => {
    const w = await fresh();
    await w.loadOrCreateWallet();
    const held = w.heldBackupPhrase();
    expect(held).not.toBeNull();
    expect(phraseToRootKey(held as string)).toBe(h.store.get(KEY));

    w.forgetBackupPhrase();
    expect(w.heldBackupPhrase()).toBeNull();
    h.authenticateAsync.mockClear();
    h.getItemAsync.mockClear();
    expect(await w.revealBackupPhrase()).toBe(held);
    expect(h.authenticateAsync).toHaveBeenCalledTimes(1);
    expect(h.getItemAsync).toHaveBeenCalledWith(KEY, expect.anything());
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
  const ALL = [KEY, MARKER, CONFIRMED, 'assert.didState', 'assert.pendingSponsorPayment'];

  async function withWallet() {
    const w = await fresh();
    await w.loadOrCreateWallet();
    h.store.set(CONFIRMED, '1');
    h.store.set('assert.didState', '{"stage":"done"}');
    h.store.set('assert.pendingSponsorPayment', '{}');
    h.authenticateAsync.mockClear();
    return w;
  }

  it('authenticates, then removes the key, its marker and all wallet state', async () => {
    const w = await withWallet();
    await w.deleteWalletFromDevice();
    expect(h.authenticateAsync).toHaveBeenCalledTimes(1);
    for (const k of ALL) expect(h.store.has(k)).toBe(false);
  });

  it('closes and deletes the database on this phone', async () => {
    h.store.set(STORAGE, 'local');
    const w = await withWallet();
    await w.deleteWalletFromDevice();
    expect(h.destroy).toHaveBeenCalledTimes(1);
    expect(h.deleteDatabaseAsync).toHaveBeenCalledWith('assert-wallet-test.db');
  });

  it('a failed unlock deletes nothing', async () => {
    const w = await withWallet();
    h.authenticateAsync.mockResolvedValue({ success: false, error: 'user_cancel' });
    await expect(w.deleteWalletFromDevice()).rejects.toThrow();
    for (const k of ALL) expect(h.store.has(k)).toBe(true);
    expect(h.deleteItemAsync).not.toHaveBeenCalled();
  });

  it('drops the open wallet and the held phrase, so the next load finds no wallet and create makes a new key', async () => {
    const w = await withWallet();
    const oldKey = h.store.get(KEY);
    await w.deleteWalletFromDevice();
    expect(w.heldBackupPhrase()).toBeNull();
    await expect(w.loadWallet()).rejects.toThrow('There is no wallet on this phone yet.');
    await w.loadOrCreateWallet();
    expect(h.store.get(KEY)).toBeDefined();
    expect(h.store.get(KEY)).not.toBe(oldKey);
  });
});
