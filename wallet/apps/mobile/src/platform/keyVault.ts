import { Utils } from '@bsv/sdk';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import * as Keystore from '../../modules/assert-keystore';
import { walletStateKey } from '../secrets/dbKey';
import { generateKek, generateKekId, openSecret, sealSecret, type SecretName } from '../secrets/envelope';

/**
 * The wallet key at rest, after bsv-wallet's secrets scheme: a random key-encryption key (KEK)
 * held by the phone's secure hardware behind its own user check (biometric or device PIN,
 * `modules/assert-keystore`), and the root key sealed under it (`src/secrets/envelope.ts`). Two
 * pieces of wallet state are sealed under a key derived from the root key instead
 * (`walletStateKey`), so restoring the phrase brings them back. The KEK is read once per app
 * process; showing the recovery phrase and deleting the wallet ask again (`recheck`).
 *
 * Policies, weakest first: `dev-plain` (dev builds on a device without a screen lock),
 * `degraded` (a screen lock exists but the OS can't gate a key: the app-level prompt runs, and
 * the app says so), `protected` (the OS enforces the check).
 *
 * The sentinel (`assert.vault`) names the KEK id, its policy and its keystore alias. It is the
 * single commit point: an upgrade stores the same KEK under a stronger alias, switches the
 * sentinel (naming the old alias as retired), deletes the old alias, then drops the retired
 * name. The envelope and sealed values never change, and an interrupted upgrade finishes on the
 * next unlock, which stays locked until the old alias is gone. The upgrade runs on a process's
 * first unlock only, before any wallet is open. Operations run one at a time.
 *
 * SECURITY: never log what passes through here.
 */

export type VaultPolicy = 'protected' | 'degraded' | 'dev-plain';
type SealedName = Exclude<SecretName, 'rootKey' | BlobName>;
/** Sealed values kept in files rather than the keychain (too large for it). */
export type BlobName = 'portrait' | 'faceCheck' | 'chipEvidence';
type KekRef = { policy: VaultPolicy; alias: string };
/** `retired`: the weaker alias an upgrade replaced, until its delete is confirmed. */
type Sentinel = { v: 1; kekId: string; policy: VaultPolicy; alias: string; retired?: KekRef };

export class WalletKeyUnreadable extends Error {
  constructor() {
    super('Your wallet key can no longer be unlocked on this phone. Restore it from your recovery phrase.');
    this.name = 'WalletKeyUnreadable';
  }
}
export class UnlockCancelled extends Error {
  constructor() {
    super('Unlock was cancelled or did not succeed.');
    this.name = 'UnlockCancelled';
  }
}
export class NoScreenLock extends Error {
  constructor() {
    super('Set a screen lock (PIN, pattern or password) on this device, then try again.');
    this.name = 'NoScreenLock';
  }
}
/** The OS can't run the check this key needs (Android 7-10: no fingerprint enrolled, or no fingerprint hardware). */
export class NoUserCheck extends Error {
  constructor() {
    super("This phone can't check your fingerprint, so it can't unlock your wallet key. Add a fingerprint in Settings, or restore your wallet from its recovery phrase.");
    this.name = 'NoUserCheck';
  }
}
export class VaultLocked extends Error {
  constructor() {
    super('The wallet is locked.');
    this.name = 'VaultLocked';
  }
}
export class DeleteIncomplete extends Error {
  constructor() {
    super('Some wallet data could not be deleted from this phone. Try again.');
    this.name = 'DeleteIncomplete';
  }
}

export class VaultExists extends Error {
  constructor() {
    super('This phone already has a wallet key.');
    this.name = 'VaultExists';
  }
}

const ENVELOPE = 'assert.rootKeyEnvelope';
const SENTINEL = 'assert.vault';
const SEALED: Record<SealedName, { key: string; legacy: string }> = {
  didState: { key: 'assert.didState.sealed', legacy: 'assert.didState' },
  pendingSponsor: { key: 'assert.pendingSponsor.sealed', legacy: 'assert.pendingSponsorPayment' },
};
// Ciphertext and a non-secret marker: readable after first unlock, never leaves this device.
const STORE: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
// Where the legacy plain wallet state was written (src/platform/secureStore.ts stateOptions).
const LEGACY: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY };
const RANK: Record<VaultPolicy, number> = { 'dev-plain': 0, degraded: 1, protected: 2 };

// Values sealed under the state key carry this in the envelope's kekId field.
const STATE_ID = 'root';

let held: { kek: number[]; kekId: string; state: number[] } | null = null;
// Whether this process's first unlock (or a provision) has run: the upgrade check runs only
// before it, while no wallet is open, so a flow holding the wallet never loses the KEK to it.
let upgradeChecked = false;

// One vault operation at a time: two prompts at once cancel each other on Android, and two
// upgrades at once could leave the sentinel and the keystore disagreeing.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(f: () => Promise<T>): Promise<T> {
  const run = queue.then(f, f);
  queue = run.catch(() => undefined);
  return run;
}

function devBuild(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__;
}

export function resolvePolicy(level: Keystore.KeystoreLevel, dev: boolean): VaultPolicy | null {
  if (level === 'protected') return 'protected';
  if (level === 'degraded') return 'degraded';
  return dev ? 'dev-plain' : null;
}

/** The sentinel, null when there is none. A sentinel that exists but can't be parsed is unreadable, never "no vault". */
async function readSentinel(): Promise<Sentinel | null> {
  const raw = await SecureStore.getItemAsync(SENTINEL, STORE);
  if (raw === null) return null;
  let s: Partial<Sentinel> | null;
  try {
    s = JSON.parse(raw) as Partial<Sentinel>;
  } catch {
    throw new WalletKeyUnreadable();
  }
  if (s?.v !== 1 || typeof s.kekId !== 'string' || (s.policy !== 'protected' && s.policy !== 'degraded' && s.policy !== 'dev-plain')) {
    throw new WalletKeyUnreadable();
  }
  const alias = typeof s.alias === 'string' ? s.alias : `assert.kek.${s.kekId}`;
  const r = s.retired;
  const retired = r && typeof r.alias === 'string' && r.policy in RANK ? { policy: r.policy, alias: r.alias } : undefined;
  return { v: 1, kekId: s.kekId, policy: s.policy, alias, ...(retired ? { retired } : {}) };
}

function writeSentinel(s: Sentinel): Promise<void> {
  return SecureStore.setItemAsync(SENTINEL, JSON.stringify(s), STORE);
}

/** Whether this phone has a wallet key, readable or not (no prompt). */
export async function hasVault(): Promise<boolean> {
  return (await SecureStore.getItemAsync(SENTINEL, STORE)) !== null;
}

/** The protection this phone's wallet key has, or null when there is none or it is unreadable (no prompt). */
export async function currentPolicy(): Promise<VaultPolicy | null> {
  return (await readSentinel().catch(() => null))?.policy ?? null;
}

/** App-level Face ID / fingerprint / passcode check; used where the OS can't gate the key. */
export async function appLevelCheck(promptMessage: string): Promise<void> {
  const r = await LocalAuthentication.authenticateAsync({ promptMessage, disableDeviceFallback: false });
  if (r.success) return;
  if (r.error === 'passcode_not_set' || r.error === 'not_enrolled') throw new NoScreenLock();
  throw new UnlockCancelled();
}

async function putKek(policy: VaultPolicy, alias: string, kek: number[], prompt: string): Promise<void> {
  const hex = Utils.toHex(kek);
  if (policy === 'dev-plain') {
    await SecureStore.setItemAsync(alias, hex, STORE);
    return;
  }
  try {
    await Keystore.putSecret(alias, hex, policy, prompt);
  } catch (e) {
    throw mapKeystoreError(e);
  }
}

async function readKek(s: Sentinel, prompt: string): Promise<string | null> {
  if (s.policy === 'dev-plain') return SecureStore.getItemAsync(s.alias, STORE);
  try {
    return await Keystore.getSecret(s.alias, prompt);
  } catch (e) {
    throw mapKeystoreError(e);
  }
}

/** Throws if the KEK may still be there: a dev-plain one is read back (it is plain in the keychain). */
async function deleteKek({ policy, alias }: KekRef): Promise<void> {
  if (policy === 'dev-plain') await deleteVerified(alias, STORE);
  else await Keystore.deleteSecret(alias);
}

// `unavailable` (lockout, no activity, hardware) passes through as is: it is not a lost key.
function mapKeystoreError(e: unknown): Error {
  const code = (e as { code?: unknown })?.code;
  if (code === 'cancelled') return new UnlockCancelled();
  if (code === 'invalidated') return new WalletKeyUnreadable();
  if (code === 'nocheck') return new NoUserCheck();
  return e instanceof Error ? e : new Error('The wallet key store is not available.');
}

/** Where the OS can't check the user itself, the app does, before the key is read. */
async function appCheckIfNeeded(s: Sentinel, prompt: string): Promise<void> {
  if (s.policy === 'degraded' || (s.policy === 'dev-plain' && !devBuild())) await appLevelCheck(prompt);
}

/**
 * Seals `rootKeyHex` under a new KEK and makes it this phone's wallet key. Writes the KEK, then
 * the envelope, then the sentinel, so an interrupted provision leaves no sentinel. Refuses when
 * a vault exists (readable or not) unless `replace` is set: an unreadable wallet is never
 * silently replaced.
 */
export function provision(rootKeyHex: string, opts: { replace?: boolean; prompt?: string } = {}): Promise<VaultPolicy> {
  return serial(async () => {
    if (!opts.replace && ((await hasVault()) || (await SecureStore.getItemAsync(ENVELOPE, STORE)) !== null)) throw new VaultExists();
    const old = opts.replace ? await readSentinel().catch(() => null) : null;
    const policy = resolvePolicy(await Keystore.capability(), devBuild());
    if (policy === null) throw new NoScreenLock();
    const kek = generateKek();
    const kekId = generateKekId();
    const alias = `assert.kek.${kekId}`;
    await putKek(policy, alias, kek, opts.prompt ?? 'Protect your wallet key');
    await SecureStore.setItemAsync(ENVELOPE, JSON.stringify(sealSecret(kek, kekId, 'rootKey', rootKeyHex)), STORE);
    await writeSentinel({ v: 1, kekId, policy, alias });
    held = { kek, kekId, state: walletStateKey(rootKeyHex) };
    upgradeChecked = true;
    if (old !== null) await deleteKek(old).catch(() => undefined);
    return policy;
  });
}

/** The root key. One OS check per app process; later calls reuse the KEK held in memory. */
export function unlock(prompt: string): Promise<string> {
  return serial(async () => {
    const s = await readSentinel();
    if (s === null) throw new WalletKeyUnreadable();
    let kek: number[];
    if (held !== null && held.kekId === s.kekId) {
      kek = held.kek;
    } else {
      await appCheckIfNeeded(s, prompt);
      const hex = await readKek(s, prompt);
      if (hex === null) throw new WalletKeyUnreadable();
      kek = Utils.toArray(hex, 'hex') as number[];
    }
    const rootKey = await openRootKey(kek, s.kekId);
    // A required upgrade must finish before the first unlock holds the KEK (bsv-wallet's rule): a
    // release build never opens a wallet on a KEK a weaker policy guarded. A failure leaves nothing
    // in memory, including a KEK a recheck just read, and the next unlock tries again. Once a
    // wallet is open, protection the phone gains later waits for the next launch.
    if (!upgradeChecked) {
      try {
        await upgradeIfNeeded(s, kek);
      } catch (e) {
        held = null;
        throw e;
      }
      upgradeChecked = true;
    }
    held = { kek, kekId: s.kekId, state: walletStateKey(rootKey) };
    return rootKey;
  });
}

async function openRootKey(kek: number[], kekId: string): Promise<string> {
  const raw = await SecureStore.getItemAsync(ENVELOPE, STORE);
  if (raw === null) throw new WalletKeyUnreadable();
  try {
    return openSecret(kek, kekId, 'rootKey', JSON.parse(raw));
  } catch {
    throw new WalletKeyUnreadable();
  }
}

/**
 * In a release build, a vault provisioned weaker than this phone can now do (a dev build's
 * dev-plain, or degraded before strong biometrics were enrolled) moves the same KEK under the
 * stronger protection: new alias, sentinel switch (old alias retired), old alias deleted. An
 * earlier upgrade that didn't get to delete its old alias finishes that first.
 */
async function upgradeIfNeeded(s: Sentinel, kek: number[]): Promise<void> {
  if (s.retired) return retire(s, s.retired);
  if (devBuild()) return;
  const target = resolvePolicy(await Keystore.capability(), false);
  if (target === null || RANK[target] <= RANK[s.policy]) return;
  const alias = `assert.kek.${s.kekId}.${target}`;
  await putKek(target, alias, kek, 'Protect your wallet key');
  const old = { policy: s.policy, alias: s.alias };
  await writeSentinel({ v: 1, kekId: s.kekId, policy: target, alias, retired: old });
  await retire({ v: 1, kekId: s.kekId, policy: target, alias }, old);
}

/** Deletes the retired alias, then drops it from the sentinel. Throws (and the vault stays locked) if the delete fails. */
async function retire(s: Sentinel, old: KekRef): Promise<void> {
  await deleteKek(old);
  await writeSentinel({ v: 1, kekId: s.kekId, policy: s.policy, alias: s.alias });
}

/** Fresh user check (showing the phrase): the OS reads the KEK again, or the app prompt where it can't. */
export function recheck(prompt: string): Promise<void> {
  return serial(async () => {
    const s = await readSentinel();
    if (s === null) throw new WalletKeyUnreadable();
    // On protected the read itself is the check. Elsewhere the read asks nothing and the app check
    // follows it, so a lost key fails before any prompt (delete then asks its own app check once).
    const hex = await readKek(s, prompt);
    if (hex === null) throw new WalletKeyUnreadable();
    await appCheckIfNeeded(s, prompt);
    // Keep what was just read, so an unlock that follows (showing the phrase before the wallet was
    // opened in this process) doesn't ask a second time.
    const kek = Utils.toArray(hex, 'hex') as number[];
    held = { kek, kekId: s.kekId, state: walletStateKey(await openRootKey(kek, s.kekId)) };
  });
}

export async function sealedGet(name: SealedName): Promise<string | null> {
  if (held === null) throw new VaultLocked();
  const { key, legacy } = SEALED[name];
  const raw = await SecureStore.getItemAsync(key, STORE);
  if (raw !== null) {
    let blob: unknown;
    try {
      blob = JSON.parse(raw);
      return openSecret(held.state, STATE_ID, name, blob);
    } catch {
      // Not sealed under this wallet's state key.
    }
    try {
      // Sealed under the KEK by an earlier build: reseal under the state key.
      const value = openSecret(held.kek, held.kekId, name, blob);
      await sealedSet(name, value);
      return value;
    } catch {
      // Another wallet's (a replace that crashed before clearing it), a KEK this phone lost, or
      // corrupt: it can never open, so drop it rather than block the DID and sponsor flows for
      // good. These values are resume state, not secrets anyone needs.
      await SecureStore.deleteItemAsync(key, STORE);
      return null;
    }
  }
  // Written in the clear before sealing existed: seal it now and drop the plain copy.
  const plain = await SecureStore.getItemAsync(legacy, LEGACY);
  if (plain === null) return null;
  await sealedSet(name, plain);
  await SecureStore.deleteItemAsync(legacy, LEGACY);
  return plain;
}

export async function sealedSet(name: SealedName, value: string): Promise<void> {
  if (held === null) throw new VaultLocked();
  await SecureStore.setItemAsync(SEALED[name].key, JSON.stringify(sealSecret(held.state, STATE_ID, name, value)), STORE);
}

/** Seals a value under the wallet state key, for a file the caller keeps (the card photo). */
export function sealBlob(name: BlobName, value: string): string {
  if (held === null) throw new VaultLocked();
  return JSON.stringify(sealSecret(held.state, STATE_ID, name, value));
}

/** Opens what sealBlob wrote; null when it never will (another wallet's, or corrupt). */
export function openBlob(name: BlobName, raw: string): string | null {
  if (held === null) throw new VaultLocked();
  try {
    return openSecret(held.state, STATE_ID, name, JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function sealedDelete(name: SealedName): Promise<void> {
  await SecureStore.deleteItemAsync(SEALED[name].key, STORE);
  await SecureStore.deleteItemAsync(SEALED[name].legacy, LEGACY);
}

/** Removes the sealed key, the sealed state, the KEK and the sentinel (last). */
export function destroyVault(): Promise<void> {
  return serial(async () => {
    const s = await readSentinel().catch(() => null);
    held = null;
    await deleteVerified(ENVELOPE, STORE);
    for (const name of Object.keys(SEALED) as SealedName[]) {
      await deleteVerified(SEALED[name].key, STORE);
      await deleteVerified(SEALED[name].legacy, LEGACY);
    }
    if (s !== null) {
      // A dev-plain KEK is read back (deleteKek). A keystore KEK can't be read back without a
      // prompt (bsv-wallet doesn't either), and its ciphertext is useless without it.
      if (s.retired) await deleteKek(s.retired);
      await deleteKek(s);
    }
    await deleteVerified(SENTINEL, STORE);
  });
}

/**
 * Deletes a keychain item and reads it back, once more if needed (bsv-wallet's rule: iOS's
 * delete can return without removing anything). Throws DeleteIncomplete if it is still there,
 * so "Delete everything" never reports success over a surviving key or ciphertext.
 */
export async function deleteVerified(key: string, options: SecureStore.SecureStoreOptions): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    await SecureStore.deleteItemAsync(key, options).catch(() => undefined);
    // A read that fails proves nothing (iOS: a passcode-only item while the phone is locked).
    if ((await SecureStore.getItemAsync(key, options).catch(() => 'unknown')) === null) return;
  }
  throw new DeleteIncomplete();
}

/** Drops the KEK held in memory, so the next unlock asks the OS again. */
export function forgetUnlock(): void {
  held = null;
}
