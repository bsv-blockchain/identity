import { KeyDeriver, PrivateKey } from '@bsv/sdk';
import type { WalletInterface } from '@bsv/sdk';
import {
  Services,
  StorageClient,
  Wallet,
  WalletSigner,
  WalletStorageManager,
} from '@bsv/wallet-toolbox-mobile';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { rootKeyToPhrase } from 'identity-core';
import { chain } from '../config';
import type { StorageChoice } from '../storage/choice';
import { localDatabaseName, openLocalStorage } from '../storage/local';
import { backupConfirmed } from './backupGate';
import { BACKUP_CONFIRMED, DID_STATE, PENDING_SPONSOR, ROOT_KEY, ROOT_KEY_PRESENT, deleteState, getState, markerOptions, setState } from './secureStore';
import { loadStorageChoice, saveStorageChoice } from './storageStore';

/** App-level user check: Face ID / Touch ID, falling back to the device passcode. */
async function authenticate(promptMessage: string): Promise<void> {
  const r = await LocalAuthentication.authenticateAsync({ promptMessage, disableDeviceFallback: false });
  if (r.success) return;
  // No device credential at all: nothing to fall back to, so the prompt fails before the user sees it.
  if (r.error === 'passcode_not_set' || r.error === 'not_enrolled') {
    throw new Error('Set a screen lock (PIN, pattern or password) on this device, then try again.');
  }
  throw new Error('Unlock was cancelled or did not succeed.');
}

type Mode = 'load' | 'create';

/**
 * Reads the root key, or makes one in 'create' mode. A key is only generated
 * when none was ever stored: if the presence marker is set but the key is gone
 * (iOS deletes passcode-bound items when the passcode is removed), we stop
 * rather than silently replace the user's wallet.
 */
async function readOrCreateRootKey(mode: Mode): Promise<{ rootKeyHex: string; isNew: boolean }> {
  const existing = await getState(ROOT_KEY);
  const marker = await SecureStore.getItemAsync(ROOT_KEY_PRESENT, markerOptions);
  if (existing !== null) {
    // Self-heal a marker lost to a crash between the two writes below.
    if (marker === null) await SecureStore.setItemAsync(ROOT_KEY_PRESENT, '1', markerOptions);
    return { rootKeyHex: existing, isNew: false };
  }
  if (marker !== null) {
    throw new Error('Your wallet key is no longer on this phone. Restore it from your recovery phrase.');
  }
  if (mode === 'load') throw new Error('There is no wallet on this phone yet.');
  const rootKeyHex = PrivateKey.fromRandom().toHex();
  await setState(ROOT_KEY, rootKeyHex);
  await SecureStore.setItemAsync(ROOT_KEY_PRESENT, '1', markerOptions);
  return { rootKeyHex, isNew: true };
}

type Opened = { wallet: WalletInterface; isNew: boolean; storage: StorageChoice };
/** What build() opened; `close` releases the local database, if that is where the data is. */
type Built = Opened & { close: () => Promise<void> };

let pending: Promise<Built> | null = null;
/**
 * Phrase for the onboarding backup screens, set after `authenticate()` in this
 * session and held only until the user confirms the backup.
 */
let onboardingPhrase: string | null = null;

/**
 * Opens the wallet on `next`, or else on the stored choice: the database on this phone, or a
 * storage server (only the one chosen in Settings or set in this build; no public fallback).
 */
async function build(mode: Mode, next?: StorageChoice): Promise<Built> {
  const c = chain();
  await authenticate('Unlock your Assert wallet');
  // After the prompt, like every other keychain read.
  const storage = next ?? (await loadStorageChoice());
  const { rootKeyHex, isNew } = await readOrCreateRootKey(mode);
  // Keep the phrase for the backup screens until it is confirmed, so they need no second prompt.
  if (isNew || !(await backupConfirmed())) onboardingPhrase = rootKeyToPhrase(rootKeyHex);

  const keyDeriver = new KeyDeriver(new PrivateKey(rootKeyHex, 'hex'));
  const storageManager = new WalletStorageManager(keyDeriver.identityKey);
  const signer = new WalletSigner(c, keyDeriver, storageManager);
  const services = new Services(c);
  const wallet = new Wallet(signer, services);
  if (storage.kind === 'local') {
    const local = await openLocalStorage(c, keyDeriver.identityKey, services);
    await storageManager.addWalletStorageProvider(local);
    return { wallet, isNew, storage, close: () => local.destroy() };
  }
  const client = new StorageClient(wallet, storage.url);
  await client.makeAvailable();
  await storageManager.addWalletStorageProvider(client);
  return { wallet, isNew, storage, close: async () => {} };
}

/** One wallet per app session. A failed attempt is not cached, so the caller can retry. */
function open(mode: Mode): Promise<Built> {
  pending ??= build(mode).catch((e: unknown) => {
    pending = null;
    throw e;
  });
  return pending;
}

function opened({ wallet, isNew, storage }: Built): Opened {
  return { wallet, isNew, storage };
}

/** Onboarding only: opens the wallet, creating the root key if this phone never had one. */
export function loadOrCreateWallet(): Promise<Opened> {
  return open('create').then(opened);
}

/** Everything after onboarding: opens the existing wallet and throws if there is no key. Never creates one. */
export function loadWallet(): Promise<Opened> {
  return open('load').then(opened);
}

/**
 * Settings > Testing: reopens the wallet on other storage, after the user check. The choice is
 * saved only once the wallet opened there, so a server that can't be reached changes nothing.
 * The key stays; certificates saved on the old storage stay there and don't show on the new one.
 */
export async function switchStorage(next: StorageChoice): Promise<void> {
  const previous = pending;
  const built = await build('load', next);
  pending = Promise.resolve(built);
  await saveStorageChoice(next);
  const old = await previous?.catch(() => null);
  if (old) await old.close();
}

/** The 24-word recovery phrase: the onboarding copy if held, else authenticate and read the key (not cached). */
export async function revealBackupPhrase(): Promise<string> {
  if (onboardingPhrase !== null) return onboardingPhrase;
  await authenticate('Show your recovery phrase');
  const rootKeyHex = await getState(ROOT_KEY);
  if (rootKeyHex === null) throw new Error('There is no wallet key on this phone.');
  return rootKeyToPhrase(rootKeyHex);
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
 * Settings > Delete everything: after the user check, removes the wallet from this phone. The
 * root key goes last, so an interrupted delete leaves a key that still loads (its marker
 * self-heals) rather than a marker with no key, which would read as a lost wallet.
 * Nothing leaves the storage server or the chain; without the key nobody can use them.
 */
export async function deleteWalletFromDevice(): Promise<void> {
  await authenticate('Delete your wallet from this phone');
  for (const key of [PENDING_SPONSOR, DID_STATE, BACKUP_CONFIRMED]) await deleteState(key);
  // The certificates on this phone go too. A storage server keeps its copy; without the key it is unreadable.
  const open = await pending?.catch(() => null);
  pending = null;
  if (open) await open.close();
  await SQLite.deleteDatabaseAsync(localDatabaseName(chain())).catch(() => {});
  await SecureStore.deleteItemAsync(ROOT_KEY_PRESENT, markerOptions);
  await deleteState(ROOT_KEY);
  onboardingPhrase = null;
}
