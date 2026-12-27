import { KeyDeriver, PrivateKey } from '@bsv/sdk';
import type { WalletInterface } from '@bsv/sdk';
import {
  Services,
  Wallet,
  WalletSigner,
  WalletStorageManager,
} from '@bsv/wallet-toolbox-mobile';
import * as SecureStore from 'expo-secure-store';
import { phraseToRootKey, rootKeyToPhrase } from 'identity-core';
import { chain } from '../config';
import { forgetPhotoChoice } from '../identity/photoChoice';
import { deleteFaceCheck } from '../face/faceCheckStore';
import { deletePortrait } from '../identity/portrait';
import { walletDatabaseKey, walletDatabaseName } from '../secrets/dbKey';
import { migrateLegacyDatabase } from '../storage/legacyDb';
import { openLocalStorage } from '../storage/local';
import { deleteWalletDatabases } from '../storage/walletFiles';
import { backupConfirmed, notifyBackupReset, setBackupConfirmed } from './backupGate';
import {
  NoUserCheck,
  WalletKeyUnreadable,
  appLevelCheck,
  deleteVerified,
  destroyVault,
  hasVault,
  provision,
  recheck,
  sealedDelete,
  unlock,
} from './keyVault';
import { createWalletMonitor, startMonitor, stopMonitor } from './monitor';
import { BACKUP_CONFIRMED, LEGACY_ROOT_KEY, PRACTICE, ROOT_KEY_PRESENT, deleteState, getState, setState, markerOptions, stateOptions } from './secureStore';

export { WalletKeyUnreadable } from './keyVault';

/** Restoring this phrase would replace a different wallet on this phone; ask the user first. */
export class DifferentWallet extends Error {
  /** True when the phone's wallet has no recorded identity: it may be this same wallet. */
  constructor(readonly unknown: boolean) {
    super(unknown ? 'This phone has a wallet that may be different.' : 'This phone has a different wallet.');
    this.name = 'DifferentWallet';
  }
}

const UNLOCK_PROMPT = 'Unlock your Assert wallet';

type Mode = 'load' | 'create';

function identityOf(rootKeyHex: string): string {
  return new PrivateKey(rootKeyHex, 'hex').toPublicKey().toString();
}

/** Validate the phrase without touching the vault or replacing the current wallet. */
export function recoveryIdentity(phrase: string): string {
  return identityOf(phraseToRootKey(phrase));
}

const RESTORED = 'assert.restoredIdentity';

/** A missing local DID after a restore is not evidence that the wallet never had a DID. */
export async function wasRestored(): Promise<boolean> {
  const identity = await getState(RESTORED);
  return identity !== null && identity === await markerIdentity();
}

/** The identity key of the wallet this phone has (or had): `'1'` from before the marker held it, or null. */
export async function markerIdentity(): Promise<string | null> {
  return SecureStore.getItemAsync(ROOT_KEY_PRESENT, markerOptions);
}

function setMarker(rootKeyHex: string): Promise<void> {
  return SecureStore.setItemAsync(ROOT_KEY_PRESENT, identityOf(rootKeyHex), markerOptions);
}

/**
 * Whether this phone has a vault. A sentinel without the marker is what an interrupted "Delete
 * everything" leaves (the marker goes before the vault), or an interrupted create or restore (the
 * marker comes after it): the delete is finished, and the create or restore runs again.
 */
async function vaultPresent(): Promise<boolean> {
  if (!(await hasVault())) return false;
  if ((await markerIdentity()) !== null) return true;
  await destroyVault();
  return false;
}

/** The phone can't read the key or can't run its check: deleting or replacing the wallet falls back to the app check. */
async function checkUserForDestructive(prompt: string): Promise<void> {
  try {
    await recheck(prompt);
  } catch (e) {
    if (!(e instanceof WalletKeyUnreadable) && !(e instanceof NoUserCheck)) throw e;
    await appLevelCheck(prompt);
  }
}

/**
 * The root key, from the vault (src/platform/keyVault.ts). A plain key from before the vault is
 * sealed into it once. A key is only generated in 'create' mode and only when this phone never
 * had one: a marker without a readable vault is a lost key (restore from the phrase), never a
 * reason to make a new wallet.
 */
async function openRootKey(mode: Mode): Promise<{ rootKeyHex: string; isNew: boolean }> {
  if (await vaultPresent()) {
    const rootKeyHex = await unlock(UNLOCK_PROMPT);
    // Self-heal: a legacy marker ('1'); a plain key left by an interrupted migration (verified: it
    // is the root key in the clear, and iOS's delete can return without removing anything).
    if ((await markerIdentity()) !== identityOf(rootKeyHex)) await setMarker(rootKeyHex);
    if ((await getState(LEGACY_ROOT_KEY)) !== null) await deleteVerified(LEGACY_ROOT_KEY, stateOptions);
    return { rootKeyHex, isNew: false };
  }
  const legacy = await getState(LEGACY_ROOT_KEY);
  if (legacy !== null) {
    await appLevelCheck(UNLOCK_PROMPT);
    // No sentinel here, so any envelope is from an interrupted earlier attempt: replace it.
    await provision(legacy, { replace: true });
    if ((await unlock(UNLOCK_PROMPT)) !== legacy) throw new Error('Moving your wallet key failed. Try again.');
    await setMarker(legacy);
    await deleteVerified(LEGACY_ROOT_KEY, stateOptions);
    return { rootKeyHex: legacy, isNew: false };
  }
  if ((await markerIdentity()) !== null) throw new WalletKeyUnreadable();
  if (mode === 'load') throw new Error('There is no wallet on this phone yet.');
  const rootKeyHex = PrivateKey.fromRandom().toHex();
  // No sentinel and no marker: any envelope is from an interrupted create.
  await provision(rootKeyHex, { replace: true });
  await setMarker(rootKeyHex);
  return { rootKeyHex, isNew: true };
}

type Opened = { wallet: WalletInterface; isNew: boolean };
/** What build() opened; `close` stops its Monitor, then releases the database. */
type Built = Opened & { close: () => Promise<void> };

let pending: Promise<Built> | null = null;
/**
 * Phrase for the onboarding backup screens, set after `authenticate()` in this
 * session and held only until the user confirms the backup.
 */
let onboardingPhrase: string | null = null;

/**
 * Opens the wallet on its database on this phone, with the Monitor that keeps its transactions
 * moving (src/platform/monitor.ts). Nothing of the wallet's is kept on a server.
 */
async function build(mode: Mode): Promise<Built> {
  const c = chain();
  const { rootKeyHex, isNew } = await openRootKey(mode);
  // Keep the phrase for the backup screens until it is confirmed, so they need no second prompt.
  if (isNew || !(await backupConfirmed())) onboardingPhrase = rootKeyToPhrase(rootKeyHex);

  const keyDeriver = new KeyDeriver(new PrivateKey(rootKeyHex, 'hex'));
  const storageManager = new WalletStorageManager(keyDeriver.identityKey);
  const signer = new WalletSigner(c, keyDeriver, storageManager);
  const services = new Services(c);
  const wallet = new Wallet(signer, services);
  const dbKey = walletDatabaseKey(rootKeyHex);
  await migrateLegacyDatabase(c, walletDatabaseName(c, keyDeriver.identityKey), dbKey, keyDeriver.identityKey);
  const local = await openLocalStorage(c, keyDeriver.identityKey, services, dbKey);
  await storageManager.addWalletStorageProvider(local);
  const monitor = createWalletMonitor(c, storageManager, services);
  startMonitor(monitor);
  return {
    wallet,
    isNew,
    close: async () => {
      await stopMonitor(monitor);
      await local.destroy();
    },
  };
}

/** One wallet per app session. A failed attempt is not cached, so the caller can retry. */
function open(mode: Mode): Promise<Built> {
  pending ??= build(mode).catch((e: unknown) => {
    pending = null;
    throw e;
  });
  return pending;
}

function opened({ wallet, isNew }: Built): Opened {
  return { wallet, isNew };
}

/** Onboarding only: opens the wallet, creating the root key if this phone never had one. */
export function loadOrCreateWallet(): Promise<Opened> {
  return open('create').then(opened);
}

/** Everything after onboarding: opens the existing wallet and throws if there is no key. Never creates one. */
export function loadWallet(): Promise<Opened> {
  return open('load').then(opened);
}

/** The 24-word recovery phrase: the onboarding copy if held, else a fresh user check every time. */
export async function revealBackupPhrase(): Promise<string> {
  if (onboardingPhrase !== null) return onboardingPhrase;
  await recheck('Show your recovery phrase');
  return rootKeyToPhrase(await unlock('Show your recovery phrase'));
}

/** The onboarding copy of the phrase, or null. Never prompts; the onboarding screens use only this. */
export function heldBackupPhrase(): string | null {
  return onboardingPhrase;
}

/** Drop the in-memory phrase once the user has confirmed their backup. */
export function forgetBackupPhrase(): void {
  onboardingPhrase = null;
}

/**
 * Settings > Delete everything: after a fresh user check (the app-level prompt when the key can't
 * be read any more), removes the wallet from this phone: wallet state, the card photo and face check result, the database here, the
 * marker, then the vault last. Interrupted before the marker goes, the wallet still opens;
 * after it, what is left of the vault counts as no wallet and is removed (vaultPresent). What is
 * on the chain stays there; without the key nobody can use it.
 */
export async function deleteWalletFromDevice(): Promise<void> {
  await checkUserForDestructive('Delete your wallet from this phone');
  await deleteState(BACKUP_CONFIRMED);
  await deleteState(PRACTICE);
  await deleteState(RESTORED);
  await sealedDelete('didState');
  await sealedDelete('pendingSponsor');
  await deletePortrait();
  await forgetPhotoChoice();
  await deleteFaceCheck();
  const open = await pending?.catch(() => null);
  pending = null;
  if (open) await open.close();
  // Every wallet database on this phone: this wallet's, wallets replaced earlier, and the plain one
  // from before encryption, each with its -wal/-shm/-journal (no stale WAL left to replay).
  await deleteWalletDatabases(chain());
  await SecureStore.deleteItemAsync(ROOT_KEY_PRESENT, markerOptions);
  await destroyVault();
  // The plain key from builds before the vault: verified, it is the root key in the clear.
  await deleteVerified(LEGACY_ROOT_KEY, stateOptions);
  onboardingPhrase = null;
  notifyBackupReset();
}

/**
 * Whether this phone has a wallet (readable or not), without unlocking it: the marker, or a plain
 * key from before the vault. Decides between home and the introduction on launch.
 */
export async function walletPresent(): Promise<boolean> {
  return (await currentIdentity()) !== null;
}

/**
 * Whose wallet this phone has: the marker's identity key; for a pre-vault install (marker '1'),
 * the plain key's; 'unknown' when a wallet exists but nothing says whose; null for none.
 */
async function currentIdentity(): Promise<string | 'unknown' | null> {
  const marker = await markerIdentity();
  if (marker !== null && marker !== '1') return marker;
  const legacy = await getState(LEGACY_ROOT_KEY);
  if (legacy !== null) return identityOf(legacy);
  if (marker === '1' || (await vaultPresent())) return 'unknown';
  return null;
}

/**
 * Restores the wallet from its 24-word phrase. When this phone has a different (or unknown)
 * wallet, only with `replace` (the user confirmed) and after the same user check as deleting it.
 * The new key is sealed first; only then, for a different wallet, do its sealed state, card photo, face check
 * result and backup flag go. The same wallet keeps its sealed state (DID progress, a pending sponsor payment): it is
 * sealed under a key derived from the root key. A different wallet's database file stays:
 * restoring its phrase brings its certificates back.
 */
export async function restoreWallet(phrase: string, opts: { replace: boolean }): Promise<void> {
  const rootKeyHex = phraseToRootKey(phrase);
  const current = await currentIdentity();
  const different = current !== null && current !== identityOf(rootKeyHex);
  if (different && !opts.replace) throw new DifferentWallet(current === 'unknown');
  if (different) await checkUserForDestructive('Replace the wallet on this phone');
  const open = await pending?.catch(() => null);
  pending = null;
  if (open) await open.close();
  await provision(rootKeyHex, { replace: true });
  await setState(RESTORED, identityOf(rootKeyHex));
  if (different) {
    await deleteState(PRACTICE);
    await sealedDelete('didState');
    await sealedDelete('pendingSponsor');
    await deletePortrait();
    await forgetPhotoChoice();
    await deleteFaceCheck();
    await deleteState(BACKUP_CONFIRMED);
  }
  await deleteVerified(LEGACY_ROOT_KEY, stateOptions);
  await setMarker(rootKeyHex);
  await setBackupConfirmed();
  onboardingPhrase = null;
  // Restored once the key and marker are saved. Opening the wallet is Home's job, so a database
  // that fails to open shows there, with "Try again", instead of failing a finished restore.
}
