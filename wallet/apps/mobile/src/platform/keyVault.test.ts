import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  store: new Map<string, string>(),
  native: new Map<string, string>(),
  // Deletes to ignore per key: iOS's delete can return without removing anything.
  stuck: new Map<string, number>(),
  level: 'protected' as 'protected' | 'degraded' | 'none',
  getSecret: vi.fn(),
  putSecret: vi.fn(),
  deleteSecret: vi.fn(),
  authenticateAsync: vi.fn(),
  // Keys whose read rejects (iOS: a WHEN_PASSCODE_SET item while the phone is locked).
  unreadable: new Set<string>(),
}));

vi.mock('expo-secure-store', () => ({
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 'passcode',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afu',
  getItemAsync: async (k: string) => {
    if (h.unreadable.has(k)) throw new Error('User interaction is not allowed.');
    return h.store.get(k) ?? null;
  },
  setItemAsync: async (k: string, v: string) => void h.store.set(k, v),
  deleteItemAsync: async (k: string) => {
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
  deleteSecret: h.deleteSecret,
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
  h.stuck.clear();
  h.unreadable.clear();
  h.store.clear();
  h.native.clear();
  h.level = 'protected';
  setDev(false);
  h.putSecret.mockReset().mockImplementation(async (a: string, hex: string) => void h.native.set(a, hex));
  h.getSecret.mockReset().mockImplementation(async (a: string) => h.native.get(a) ?? null);
  h.deleteSecret.mockReset().mockImplementation(async (a: string) => void h.native.delete(a));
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

  it('uses the app-level check on degraded (the KEK read there asks nothing)', async () => {
    h.level = 'degraded';
    const v = await fresh();
    await v.provision(ROOT);
    await v.recheck('Show phrase');
    expect(h.authenticateAsync).toHaveBeenCalledTimes(1);
  });

  it('on degraded, a lost KEK fails before the app check', async () => {
    h.level = 'degraded';
    const v = await fresh();
    await v.provision(ROOT);
    h.native.clear();
    await expect(v.recheck('Delete')).rejects.toBeInstanceOf(v.WalletKeyUnreadable);
    expect(h.authenticateAsync).not.toHaveBeenCalled();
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

  it('quarantines ownerless plaintext instead of attaching it to the current wallet', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    h.store.set('assert.didState', '{"stage":"done"}');
    await expect(v.sealedGet('didState')).rejects.toThrow('owner');
    expect(h.store.get('assert.didState')).toBe('{"stage":"done"}');
    expect(h.store.has('assert.didState.sealed')).toBe(false);
  });

  it("a value sealed under a replaced key blocks reuse and stays on disk", async () => {
    const v = await fresh();
    await v.provision(ROOT);
    await v.sealedSet('didState', '{"stage":"done"}');
    const stale = h.store.get('assert.didState.sealed')!;
    await switchVault(v, '22'.repeat(32));
    h.store.set('assert.didState.sealed', stale);
    await expect(v.sealedGet('didState')).rejects.toThrow('history');
    expect(h.store.has('assert.didState.sealed')).toBe(true);
  });

  it('an unparseable sealed value blocks reuse and stays on disk', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    h.store.set('assert.pendingSponsor.sealed', 'not json');
    await expect(v.sealedGet('pendingSponsor')).rejects.toThrow('history');
    expect(h.store.has('assert.pendingSponsor.sealed')).toBe(true);
  });
});

describe('sealed blobs (files outside the keychain)', () => {
  it('round-trip under the wallet state key, with no plaintext in the blob', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    const raw = v.sealBlob('portrait', 'PHOTO-BYTES');
    expect(raw).not.toContain('PHOTO-BYTES');
    expect(v.openBlob('portrait', raw)).toBe('PHOTO-BYTES');
  });

  it("another wallet's blob, or a corrupt one, opens as null", async () => {
    const v = await fresh();
    await v.provision(ROOT);
    const raw = v.sealBlob('portrait', 'PHOTO-BYTES');
    expect(v.openBlob('portrait', 'not json')).toBeNull();
    await switchVault(v, '22'.repeat(32));
    expect(v.openBlob('portrait', raw)).toBeNull();
  });

  it('need an unlocked vault', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    const raw = v.sealBlob('portrait', 'PHOTO-BYTES');
    v.forgetUnlock();
    expect(() => v.sealBlob('portrait', 'x')).toThrow(v.VaultLocked);
    expect(() => v.openBlob('portrait', raw)).toThrow(v.VaultLocked);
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

describe('verified delete', () => {
  it('destroyVault deletes again when a delete silently left the item', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    h.stuck.set('assert.rootKeyEnvelope', 1);
    await v.destroyVault();
    expect(h.store.has('assert.rootKeyEnvelope')).toBe(false);
  });

  it('destroyVault fails, and says so, when an item survives every delete', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    h.stuck.set('assert.vault', 9);
    await expect(v.destroyVault()).rejects.toBeInstanceOf(v.DeleteIncomplete);
  });

  it("a dev-plain KEK (plain in the keychain) is read back after its delete", async () => {
    h.level = 'none';
    setDev(true);
    const v = await fresh();
    await v.provision(ROOT);
    const alias = [...h.store.keys()].find((k) => k.startsWith('assert.kek.'))!;
    h.stuck.set(alias, 9);
    await expect(v.destroyVault()).rejects.toBeInstanceOf(v.DeleteIncomplete);
  });
});

describe('checkpoint A findings', () => {
  it('an unavailable keystore error is not reported as an unreadable wallet', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    v.forgetUnlock();
    h.getSecret.mockRejectedValueOnce(Object.assign(new Error('lockout'), { code: 'unavailable' }));
    const e = await v.unlock('Unlock').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(Error);
    expect(e).not.toBeInstanceOf(v.WalletKeyUnreadable);
  });

  it('a corrupt sentinel still counts as a vault, and unlock reports it unreadable', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    v.forgetUnlock();
    h.store.set('assert.vault', 'not json');
    expect(await v.hasVault()).toBe(true);
    await expect(v.unlock('Unlock')).rejects.toBeInstanceOf(v.WalletKeyUnreadable);
  });

  it('provision refuses to overwrite an existing vault even for a legacy migration', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    await expect(v.provision('11'.repeat(32))).rejects.toBeInstanceOf(v.VaultExists);
    await expect(v.provision('11'.repeat(32), { migrateLegacy: true })).rejects.toBeInstanceOf(v.VaultExists);
    v.forgetUnlock();
    expect(await v.unlock('Unlock')).toBe(ROOT);
  });

  it('two unlocks at once share one OS check', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    v.forgetUnlock();
    const [a, b] = await Promise.all([v.unlock('Unlock'), v.unlock('Unlock')]);
    expect(a).toBe(ROOT);
    expect(b).toBe(ROOT);
    expect(h.getSecret).toHaveBeenCalledTimes(1);
  });

  it('an upgrade keeps the KEK: the envelope and sealed values are untouched', async () => {
    h.level = 'degraded';
    let v = await fresh();
    await v.provision(ROOT);
    await v.sealedSet('didState', 'state');
    const envelope = h.store.get('assert.rootKeyEnvelope');
    const sealed = h.store.get('assert.didState.sealed');
    h.level = 'protected';
    v = await fresh();
    expect(await v.unlock('Unlock')).toBe(ROOT);
    expect(await v.currentPolicy()).toBe('protected');
    expect(h.store.get('assert.rootKeyEnvelope')).toBe(envelope);
    expect(h.store.get('assert.didState.sealed')).toBe(sealed);
    expect(await v.sealedGet('didState')).toBe('state');
  });

  it('a failed upgrade does not unlock (as bsv-wallet); the next unlock upgrades and opens', async () => {
    h.level = 'degraded';
    let v = await fresh();
    await v.provision(ROOT);
    h.level = 'protected';
    h.putSecret.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'cancelled' }));
    v = await fresh();
    await expect(v.unlock('Unlock')).rejects.toBeInstanceOf(v.UnlockCancelled);
    expect(await v.currentPolicy()).toBe('degraded');
    await expect(v.sealedGet('didState')).rejects.toBeInstanceOf(v.VaultLocked);
    expect(await v.unlock('Unlock')).toBe(ROOT);
    expect(await v.currentPolicy()).toBe('protected');
  });

  it('after the first unlock, an upgrade waits for the next launch: the held KEK stays', async () => {
    h.level = 'degraded';
    let v = await fresh();
    await v.provision(ROOT);
    v = await fresh();
    expect(await v.unlock('Unlock')).toBe(ROOT);
    h.level = 'protected';
    const puts = h.putSecret.mock.calls.length;
    expect(await v.unlock('Unlock')).toBe(ROOT);
    expect(h.putSecret.mock.calls.length).toBe(puts);
    await v.sealedSet('didState', 'state');
    expect(await v.currentPolicy()).toBe('degraded');
    v = await fresh();
    expect(await v.unlock('Unlock')).toBe(ROOT);
    expect(await v.currentPolicy()).toBe('protected');
  });

  it('a wallet just provisioned is not upgraded in the same process', async () => {
    h.level = 'degraded';
    const v = await fresh();
    await v.provision(ROOT);
    h.level = 'protected';
    expect(await v.unlock('Unlock')).toBe(ROOT);
    expect(await v.currentPolicy()).toBe('degraded');
  });

  it('a failed upgrade right after a fresh check leaves no KEK in memory', async () => {
    h.level = 'degraded';
    let v = await fresh();
    await v.provision(ROOT);
    h.level = 'protected';
    v = await fresh();
    await v.recheck('Show your recovery phrase');
    h.putSecret.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'cancelled' }));
    await expect(v.unlock('Show your recovery phrase')).rejects.toBeInstanceOf(v.UnlockCancelled);
    await expect(v.sealedGet('didState')).rejects.toBeInstanceOf(v.VaultLocked);
  });

  it('a dev-plain vault in a release build asks the app-level check and upgrades to degraded', async () => {
    h.level = 'none';
    setDev(true);
    let v = await fresh();
    await v.provision(ROOT);
    h.level = 'degraded';
    setDev(false);
    v = await fresh();
    expect(await v.unlock('Unlock')).toBe(ROOT);
    expect(h.authenticateAsync).toHaveBeenCalled();
    expect(await v.currentPolicy()).toBe('degraded');
  });
});


describe('review: sealed state under the root key', () => {
  it('a same-wallet reprovision (restore after a lost KEK) still opens the sealed state', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    await v.sealedSet('pendingSponsor', 'payment');
    h.native.clear();
    await switchVault(v, ROOT);
    expect(await v.sealedGet('pendingSponsor')).toBe('payment');
  });

  it("another wallet's state blocks reuse and stays on disk", async () => {
    const v = await fresh();
    await v.provision(ROOT);
    await v.sealedSet('didState', 'state');
    await switchVault(v, '22'.repeat(32));
    await expect(v.sealedGet('didState')).rejects.toThrow('history');
  });

  it('a value sealed under the KEK by an earlier build opens and is resealed under the root key', async () => {
    const { sealSecret } = await import('../secrets/envelope');
    const v = await fresh();
    await v.provision(ROOT);
    const s = JSON.parse(h.store.get('assert.vault')!) as { kekId: string; alias: string };
    const kek = [...Buffer.from(h.native.get(s.alias)!, 'hex')];
    h.store.set('assert.didState.sealed', JSON.stringify(sealSecret(kek, s.kekId, 'didState', 'old')));
    expect(await v.sealedGet('didState')).toBe('old');
    expect(JSON.parse(h.store.get('assert.didState.sealed')!).kekId).not.toBe(s.kekId);
    h.native.clear();
    await switchVault(v, ROOT);
    expect(await v.sealedGet('didState')).toBe('old');
  });

  it('a fresh check alone (no unlock) is enough to read the sealed state', async () => {
    const v = await fresh();
    await v.provision(ROOT);
    await v.sealedSet('didState', 'state');
    v.forgetUnlock();
    await v.recheck('Show your recovery phrase');
    expect(await v.sealedGet('didState')).toBe('state');
  });
});

describe('review: upgrade cleanup', () => {
  it('a failed delete of the old alias leaves the wallet locked; the next unlock deletes it and opens', async () => {
    h.level = 'degraded';
    let v = await fresh();
    await v.provision(ROOT);
    const oldAlias = [...h.native.keys()][0];
    h.level = 'protected';
    v = await fresh();
    h.deleteSecret.mockRejectedValueOnce(Object.assign(new Error('busy'), { code: 'unavailable' }));
    await expect(v.unlock('Unlock')).rejects.toThrow('busy');
    await expect(v.sealedGet('didState')).rejects.toBeInstanceOf(v.VaultLocked);
    expect(h.native.has(oldAlias)).toBe(true);
    expect(await v.unlock('Unlock')).toBe(ROOT);
    expect(h.native.has(oldAlias)).toBe(false);
    expect(await v.currentPolicy()).toBe('protected');
  });

  it('a kill after the sentinel switch: the next unlock deletes the old alias', async () => {
    h.level = 'degraded';
    let v = await fresh();
    await v.provision(ROOT);
    const oldAlias = [...h.native.keys()][0];
    h.level = 'protected';
    v = await fresh();
    // The kill: the old alias's delete never ran.
    h.deleteSecret.mockImplementationOnce(() => new Promise(() => undefined));
    void v.unlock('Unlock');
    await vi.waitFor(() => expect(h.deleteSecret).toHaveBeenCalled());
    v = await fresh();
    expect(await v.unlock('Unlock')).toBe(ROOT);
    expect(h.native.has(oldAlias)).toBe(false);
  });

  it('a dev-plain alias is read back after its delete; a survivor keeps the wallet locked', async () => {
    h.level = 'none';
    setDev(true);
    let v = await fresh();
    await v.provision(ROOT);
    const oldAlias = [...h.store.keys()].find((k) => k.startsWith('assert.kek.'))!;
    h.level = 'protected';
    setDev(false);
    h.stuck.set(oldAlias, 9);
    v = await fresh();
    await expect(v.unlock('Unlock')).rejects.toBeInstanceOf(v.DeleteIncomplete);
    h.stuck.clear();
    expect(await v.unlock('Unlock')).toBe(ROOT);
    expect(h.store.has(oldAlias)).toBe(false);
  });

  it('destroyVault deletes an old alias an interrupted upgrade left', async () => {
    h.level = 'degraded';
    let v = await fresh();
    await v.provision(ROOT);
    h.level = 'protected';
    v = await fresh();
    h.deleteSecret.mockRejectedValueOnce(new Error('busy'));
    await expect(v.unlock('Unlock')).rejects.toThrow();
    await v.destroyVault();
    expect(h.native.size).toBe(0);
  });
});

describe('review: verified delete', () => {
  it('a read that fails after the delete is not proof the item is gone', async () => {
    const v = await fresh();
    h.store.set('assert.rootKey', ROOT);
    h.stuck.set('assert.rootKey', 9);
    h.unreadable.add('assert.rootKey');
    await expect(v.deleteVerified('assert.rootKey', {})).rejects.toBeInstanceOf(v.DeleteIncomplete);
  });
});

describe('review: no user check possible', () => {
  it("a keystore 'nocheck' (no fingerprint left, no fingerprint hardware) is NoUserCheck, not a transient error", async () => {
    const v = await fresh();
    await v.provision(ROOT);
    v.forgetUnlock();
    h.getSecret.mockRejectedValueOnce(Object.assign(new Error('no fingerprints'), { code: 'nocheck' }));
    await expect(v.unlock('Unlock')).rejects.toBeInstanceOf(v.NoUserCheck);
  });
});

// Exercise the vault primitives beneath the wallet coordinator in isolation.
async function switchVault(v: typeof import('./keyVault'), root: string) {
  const id = 'a'.repeat(16);
  await v.stageRoot(id, root, '02' + 'a'.repeat(64), 'test', null, 'restore', true);
  await (await v.verifyStage(id)).activate();
  await v.retirePrevious(id);
  await v.clearStage(id, false);
}

it('retains the working alias if a stronger write reports success but cannot be read back', async () => {
  h.level = 'degraded';
  await (await fresh()).provision(ROOT);
  const original = h.store.get('assert.vault');
  const old = [...h.native.keys()][0]!;
  h.level = 'protected';
  h.putSecret.mockResolvedValueOnce(undefined);
  await expect((await fresh()).unlock('test')).rejects.toThrow();
  expect(h.store.get('assert.vault')).toBe(original);
  expect(h.native.has(old)).toBe(true);
  expect(await (await fresh()).unlock('test')).toBe(ROOT);
  expect(h.native.has(old)).toBe(false);
});
