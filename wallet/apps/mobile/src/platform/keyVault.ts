import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import * as Keystore from '../../modules/assert-keystore';
import { generateKek, generateKekId, openSecret, sealSecret, type SecretName } from '../secrets/envelope';
import { Utils } from '@bsv/sdk';

/**
 * The wallet key at rest, after bsv-wallet's secrets scheme: a random key-encryption key (KEK)
 * held by the phone's secure hardware behind its own user check (biometric or device PIN,
 * `modules/assert-keystore`), and the root key plus two pieces of wallet state sealed under it
 * (`src/secrets/envelope.ts`). The KEK is read once per app process; showing the recovery
 * phrase and deleting the wallet ask again (`recheck`).
 *
 * Policies: `protected` (the OS enforces the check), `degraded` (a screen lock exists but the OS
 * can't gate a key: the app-level prompt runs, and the app says so), `dev-plain` (dev builds on
 * a device without a screen lock only).
 *
 * Every KEK has its own keystore alias (`assert.kek.<id>`), so replacing one (an upgrade) writes
 * the new KEK and reseals before the old one is deleted. SECURITY: never log what passes here.
 */

export type VaultPolicy = 'protected' | 'degraded' | 'dev-plain';
type SealedName = Exclude<SecretName, 'rootKey'>;
type Sentinel = { v: 1; kekId: string; policy: VaultPolicy };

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
export class VaultLocked extends Error {
  constructor() {
    super('The wallet is locked.');
    this.name = 'VaultLocked';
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

let held: { kek: number[]; kekId: string } | null = null;

const kekAlias = (kekId: string) => `assert.kek.${kekId}`;

function devBuild(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__;
}

export function resolvePolicy(level: Keystore.KeystoreLevel, dev: boolean): VaultPolicy | null {
  if (level === 'protected') return 'protected';
  if (level === 'degraded') return 'degraded';
  return dev ? 'dev-plain' : null;
}

async function readSentinel(): Promise<Sentinel | null> {
  const raw = await SecureStore.getItemAsync(SENTINEL, STORE);
  if (raw === null) return null;
  try {
    const s = JSON.parse(raw) as Sentinel;
    return s?.v === 1 && typeof s.kekId === 'string' ? s : null;
  } catch {
    return null;
  }
}

/** Whether this phone has a sealed wallet key (no prompt). */
export async function hasVault(): Promise<boolean> {
  return (await readSentinel()) !== null;
}

/** The protection this phone's wallet key has, or null when there is none (no prompt). */
export async function currentPolicy(): Promise<VaultPolicy | null> {
  return (await readSentinel())?.policy ?? null;
}

/** App-level Face ID / fingerprint / passcode check; used where the OS can't gate the key. */
export async function appLevelCheck(promptMessage: string): Promise<void> {
  const r = await LocalAuthentication.authenticateAsync({ promptMessage, disableDeviceFallback: false });
  if (r.success) return;
  if (r.error === 'passcode_not_set' || r.error === 'not_enrolled') throw new NoScreenLock();
  throw new UnlockCancelled();
}

async function putKek(policy: VaultPolicy, kekId: string, kek: number[], prompt: string): Promise<void> {
  const hex = Utils.toHex(kek);
  if (policy === 'dev-plain') {
    await SecureStore.setItemAsync(kekAlias(kekId), hex, STORE);
    return;
  }
  try {
    await Keystore.putSecret(kekAlias(kekId), hex, policy, prompt);
  } catch (e) {
    throw mapKeystoreError(e);
  }
}

async function readKek(s: Sentinel, prompt: string): Promise<string | null> {
  if (s.policy === 'dev-plain') return SecureStore.getItemAsync(kekAlias(s.kekId), STORE);
  try {
    return await Keystore.getSecret(kekAlias(s.kekId), prompt);
  } catch (e) {
    throw mapKeystoreError(e);
  }
}

async function deleteKek(s: Sentinel): Promise<void> {
  if (s.policy === 'dev-plain') await SecureStore.deleteItemAsync(kekAlias(s.kekId), STORE);
  else await Keystore.deleteSecret(kekAlias(s.kekId));
}

function mapKeystoreError(e: unknown): Error {
  const code = (e as { code?: unknown })?.code;
  if (code === 'cancelled') return new UnlockCancelled();
  if (code === 'invalidated') return new WalletKeyUnreadable();
  return e instanceof Error ? e : new Error('The wallet key store is not available.');
}

/**
 * Seals `rootKeyHex` under a new KEK and makes it this phone's wallet key. Writes the KEK, then
 * the envelope, then the sentinel, so an interrupted provision leaves no sentinel (no vault).
 */
export async function provision(rootKeyHex: string, prompt = 'Protect your wallet key'): Promise<VaultPolicy> {
  const policy = resolvePolicy(await Keystore.capability(), devBuild());
  if (policy === null) throw new NoScreenLock();
  const kek = generateKek();
  const kekId = generateKekId();
  await putKek(policy, kekId, kek, prompt);
  await SecureStore.setItemAsync(ENVELOPE, JSON.stringify(sealSecret(kek, kekId, 'rootKey', rootKeyHex)), STORE);
  await SecureStore.setItemAsync(SENTINEL, JSON.stringify({ v: 1, kekId, policy } satisfies Sentinel), STORE);
  held = { kek, kekId };
  return policy;
}

/** The root key. One OS check per app process; later calls reuse the KEK held in memory. */
export async function unlock(prompt: string): Promise<string> {
  const s = await readSentinel();
  if (s === null) throw new WalletKeyUnreadable();
  if (held === null || held.kekId !== s.kekId) {
    if (s.policy === 'degraded') await appLevelCheck(prompt);
    const hex = await readKek(s, prompt);
    if (hex === null) throw new WalletKeyUnreadable();
    held = { kek: Utils.toArray(hex, 'hex') as number[], kekId: s.kekId };
  }
  const rootKey = await openRootKey();
  await upgradeIfNeeded(s, rootKey);
  return rootKey;
}

async function openRootKey(): Promise<string> {
  if (held === null) throw new VaultLocked();
  const raw = await SecureStore.getItemAsync(ENVELOPE, STORE);
  if (raw === null) throw new WalletKeyUnreadable();
  try {
    return openSecret(held.kek, held.kekId, 'rootKey', JSON.parse(raw));
  } catch {
    throw new WalletKeyUnreadable();
  }
}

/**
 * In a release build, a vault provisioned weaker than this phone can now do (a dev build's
 * dev-plain, or degraded before strong biometrics were enrolled) is resealed under a protected
 * KEK. New KEK and reseal first, sentinel switch next, old KEK deleted last.
 */
async function upgradeIfNeeded(s: Sentinel, rootKey: string): Promise<void> {
  if (devBuild() || s.policy === 'protected') return;
  if ((await Keystore.capability()) !== 'protected') return;
  const values: [SealedName, string][] = [];
  for (const name of Object.keys(SEALED) as SealedName[]) {
    const v = await sealedGet(name);
    if (v !== null) values.push([name, v]);
  }
  await provision(rootKey);
  for (const [name, v] of values) await sealedSet(name, v);
  await deleteKek(s);
}

/** Fresh user check (showing the phrase): the OS reads the KEK again, or the app prompt where it can't. */
export async function recheck(prompt: string): Promise<void> {
  const s = await readSentinel();
  if (s === null) throw new WalletKeyUnreadable();
  if (s.policy === 'protected') {
    if ((await readKek(s, prompt)) === null) throw new WalletKeyUnreadable();
    return;
  }
  if (s.policy === 'degraded') await appLevelCheck(prompt);
  // dev-plain: no screen lock to check against (dev builds only).
}

export async function sealedGet(name: SealedName): Promise<string | null> {
  if (held === null) throw new VaultLocked();
  const { key, legacy } = SEALED[name];
  const raw = await SecureStore.getItemAsync(key, STORE);
  if (raw !== null) return openSecret(held.kek, held.kekId, name, JSON.parse(raw));
  // Written in the clear before sealing existed: seal it now and drop the plain copy.
  const plain = await SecureStore.getItemAsync(legacy, LEGACY);
  if (plain === null) return null;
  await sealedSet(name, plain);
  await SecureStore.deleteItemAsync(legacy, LEGACY);
  return plain;
}

export async function sealedSet(name: SealedName, value: string): Promise<void> {
  if (held === null) throw new VaultLocked();
  await SecureStore.setItemAsync(SEALED[name].key, JSON.stringify(sealSecret(held.kek, held.kekId, name, value)), STORE);
}

export async function sealedDelete(name: SealedName): Promise<void> {
  await SecureStore.deleteItemAsync(SEALED[name].key, STORE);
  await SecureStore.deleteItemAsync(SEALED[name].legacy, LEGACY);
}

/** Removes the sealed key, the sealed state, the KEK and the sentinel (last). */
export async function destroyVault(): Promise<void> {
  const s = await readSentinel();
  await SecureStore.deleteItemAsync(ENVELOPE, STORE);
  for (const name of Object.keys(SEALED) as SealedName[]) await sealedDelete(name);
  if (s !== null) await deleteKek(s);
  await SecureStore.deleteItemAsync(SENTINEL, STORE);
  held = null;
}

/** Drops the KEK held in memory, so the next unlock asks the OS again. */
export function forgetUnlock(): void {
  held = null;
}
