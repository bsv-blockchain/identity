import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  store: new Map<string, string>(),
  native: new Map<string, string>(),
  level: 'protected' as 'protected' | 'degraded' | 'none',
  getSecret: vi.fn(),
  putSecret: vi.fn(),
  authenticateAsync: vi.fn(),
}));

vi.mock('expo-secure-store', () => ({
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 'passcode',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afu',
  getItemAsync: async (k: string) => h.store.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void h.store.set(k, v),
  deleteItemAsync: async (k: string) => void h.store.delete(k),
}));

vi.mock('expo-local-authentication', () => ({ authenticateAsync: h.authenticateAsync }));

vi.mock('../../modules/assert-keystore', () => ({
  capability: async () => h.level,
  putSecret: h.putSecret,
  getSecret: h.getSecret,
  deleteSecret: async (a: string) => void h.native.delete(a),
}));

const ROOT = '7f'.repeat(32);

async function fresh() {
  vi.resetModules();
  return import('./keyVault');
}

function setDev(dev: boolean) {
  (globalThis as { __DEV__?: boolean }).__DEV__ = dev;
}

beforeEach(() => {
  h.store.clear();
  h.native.clear();
  h.level = 'protected';
  setDev(false);
  h.putSecret.mockReset().mockImplementation(async (a: string, hex: string) => void h.native.set(a, hex));
  h.getSecret.mockReset().mockImplementation(async (a: string) => h.native.get(a) ?? null);
  h.authenticateAsync.mockReset().mockResolvedValue({ success: true });
});

describe('resolvePolicy', () => {
  it('maps the device capability to a policy, dev-plain only in dev builds', async () => {
    const { resolvePolicy } = await fresh();
    expect(resolvePolicy('protected', false)).toBe('protected');
    expect(resolvePolicy('degraded', false)).toBe('degraded');
    expect(resolvePolicy('none', false)).toBeNull();
    expect(resolvePolicy('none', true)).toBe('dev-plain');
  });
});

describe('provision and unlock', () => {
  it('provision then unlock returns the same root key, prompting once', async () => {
    const v = await fresh();
    expect(await v.provision(ROOT)).toBe('protected');
    v.forgetUnlock();
    expect(await v.unlock('Unlock')).toBe(ROOT);
    expect(await v.unlock('Unlock')).toBe(ROOT);
    expect(h.getSecret).toHaveBeenCalledTimes(1);
  });

  it('stores no plaintext root key anywhere outside the native module', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    for (const value of h.store.values()) expect(value).not.toContain(ROOT);
  });

  it('refuses to provision without a screen lock in a release build', async () => {
    h.level = 'none';
    const v = await fresh();
    await expect(v.provision(ROOT)).rejects.toBeInstanceOf(v.NoScreenLock);
  });

  it('unlock with the KEK gone throws WalletKeyUnreadable', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    v.forgetUnlock();
    h.native.clear();
    await expect(v.unlock('Unlock')).rejects.toBeInstanceOf(v.WalletKeyUnreadable);
  });

  it('unlock with an invalidated keystore key throws WalletKeyUnreadable', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    v.forgetUnlock();
    h.getSecret.mockRejectedValueOnce(Object.assign(new Error('gone'), { code: 'invalidated' }));
    await expect(v.unlock('Unlock')).rejects.toBeInstanceOf(v.WalletKeyUnreadable);
  });

  it('unlock with a corrupt envelope throws WalletKeyUnreadable', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    v.forgetUnlock();
    h.store.set('assert.rootKeyEnvelope', JSON.stringify({ v: 1, kekId: 'x', salt: '00', c: '00' }));
    await expect(v.unlock('Unlock')).rejects.toBeInstanceOf(v.WalletKeyUnreadable);
  });

  it('a cancelled check throws UnlockCancelled and a later unlock retries', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    v.forgetUnlock();
    h.getSecret.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'cancelled' }));
    await expect(v.unlock('Unlock')).rejects.toBeInstanceOf(v.UnlockCancelled);
    expect(await v.unlock('Unlock')).toBe(ROOT);
  });

  it('degraded: the app-level check runs before the key is read', async () => {
    h.level = 'degraded';
    const v = await fresh();
    await v.provision(ROOT);
    v.forgetUnlock();
    h.authenticateAsync.mockResolvedValueOnce({ success: false, error: 'user_cancel' });
    await expect(v.unlock('Unlock')).rejects.toBeInstanceOf(v.UnlockCancelled);
    expect(h.getSecret).not.toHaveBeenCalled();
  });
});

describe('recheck', () => {
  it('reads the KEK again on protected', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    await v.recheck('Show phrase');
    expect(h.getSecret).toHaveBeenCalledTimes(1);
    expect(h.authenticateAsync).not.toHaveBeenCalled();
  });

  it('uses the app-level check on degraded', async () => {
    h.level = 'degraded';
    const v = await fresh();
    await v.provision(ROOT);
    await v.recheck('Show phrase');
    expect(h.authenticateAsync).toHaveBeenCalledTimes(1);
    expect(h.getSecret).not.toHaveBeenCalled();
  });
});

describe('sealed values', () => {
  it('round-trip and store no plaintext', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    await v.sealedSet('didState', '{"stage":"done","did":"did:bsv:abc"}');
    expect(await v.sealedGet('didState')).toBe('{"stage":"done","did":"did:bsv:abc"}');
    for (const value of h.store.values()) expect(value).not.toContain('did:bsv:abc');
  });

  it('need an unlocked vault', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    v.forgetUnlock();
    await expect(v.sealedGet('didState')).rejects.toBeInstanceOf(v.VaultLocked);
  });

  it('a legacy plain didState is sealed on first read and the plain item deleted', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    h.store.set('assert.didState', '{"stage":"done"}');
    expect(await v.sealedGet('didState')).toBe('{"stage":"done"}');
    expect(h.store.has('assert.didState')).toBe(false);
    expect(await v.sealedGet('didState')).toBe('{"stage":"done"}');
  });
});

describe('upgrade and destroy', () => {
  it('a release build reseals a dev-plain vault under a protected key when the device can do it', async () => {
    h.level = 'none';
    setDev(true);
    let v = await fresh();
    expect(await v.provision(ROOT)).toBe('dev-plain');
    await v.sealedSet('pendingSponsor', 'payment');
    h.level = 'protected';
    setDev(false);
    v = await fresh();
    expect(await v.unlock('Unlock')).toBe(ROOT);
    expect(await v.currentPolicy()).toBe('protected');
    expect(await v.sealedGet('pendingSponsor')).toBe('payment');
    expect(h.putSecret).toHaveBeenCalledWith(expect.stringMatching(/^assert\.kek\./), expect.any(String), 'protected', expect.any(String));
  });

  it('destroyVault removes every vault item and the KEK', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    await v.sealedSet('didState', 'x');
    await v.destroyVault();
    expect([...h.store.keys()].filter((k) => k !== 'assert.walletStorage')).toEqual([]);
    expect(h.native.size).toBe(0);
    expect(await v.currentPolicy()).toBeNull();
  });
});
