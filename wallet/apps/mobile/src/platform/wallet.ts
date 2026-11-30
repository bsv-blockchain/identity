import { KeyDeriver, PrivateKey } from '@bsv/sdk';
import type { WalletInterface } from '@bsv/sdk';
import {
  Services,
  StorageClient,
  Wallet,
  WalletSigner,
  WalletStorageManager,
} from '@bsv/wallet-toolbox-mobile';
import * as SecureStore from 'expo-secure-store';
import { rootKeyToPhrase } from 'identity-core';
import { backupConfirmed } from './backupGate';
import { ROOT_KEY, ROOT_KEY_PRESENT, getState, rootKeyOptions, setState } from './secureStore';

type Chain = 'test' | 'main';

function chain(): Chain {
  const c = process.env.EXPO_PUBLIC_CHAIN ?? 'test';
  if (c !== 'test' && c !== 'main') throw new Error(`EXPO_PUBLIC_CHAIN must be 'test' or 'main', got '${c}'`);
  return c;
}

function storageUrl(): string {
  const url = process.env.EXPO_PUBLIC_WALLET_STORAGE_URL;
  // No public fallback: the wallet must only ever talk to the storage we configured.
  if (url === undefined || url === '') {
    throw new Error('EXPO_PUBLIC_WALLET_STORAGE_URL is not set. Set it to the wallet storage URL and rebuild the bundle.');
  }
  return url;
}

/**
 * Reads the root key (Face ID / passcode prompt) or makes one. A key is only
 * generated when none was ever stored: if the presence marker is set but the
 * key reads back null (iOS drops auth-bound items when biometrics change), we
 * stop rather than silently replace the user's wallet.
 */
async function loadOrCreateRootKey(): Promise<{ rootKeyHex: string; isNew: boolean }> {
  const existing = await SecureStore.getItemAsync(ROOT_KEY, rootKeyOptions);
  if (existing !== null) return { rootKeyHex: existing, isNew: false };
  if ((await getState(ROOT_KEY_PRESENT)) !== null) {
    throw new Error('Your wallet key is no longer readable on this phone. Restore it from your recovery phrase.');
  }
  const rootKeyHex = PrivateKey.fromRandom().toHex();
  await SecureStore.setItemAsync(ROOT_KEY, rootKeyHex, rootKeyOptions);
  await setState(ROOT_KEY_PRESENT, '1');
  return { rootKeyHex, isNew: true };
}

let pending: Promise<{ wallet: WalletInterface; isNew: boolean }> | null = null;
/** Phrase for the onboarding backup screens. Held only between wallet creation and backup confirmation. */
let onboardingPhrase: string | null = null;

async function build(): Promise<{ wallet: WalletInterface; isNew: boolean }> {
  const url = storageUrl();
  const c = chain();
  const { rootKeyHex, isNew } = await loadOrCreateRootKey();
  // Keep the phrase for the backup screens until the user confirms it, so they need no second Face ID prompt.
  if (isNew || !(await backupConfirmed())) onboardingPhrase = rootKeyToPhrase(rootKeyHex);

  const keyDeriver = new KeyDeriver(new PrivateKey(rootKeyHex, 'hex'));
  const storageManager = new WalletStorageManager(keyDeriver.identityKey);
  const signer = new WalletSigner(c, keyDeriver, storageManager);
  const wallet = new Wallet(signer, new Services(c));
  const client = new StorageClient(wallet, url);
  await client.makeAvailable();
  await storageManager.addWalletStorageProvider(client);
  return { wallet, isNew };
}

/** One wallet per app session. A failed attempt is not cached, so the caller can retry. */
export function loadOrCreateWallet(): Promise<{ wallet: WalletInterface; isNew: boolean }> {
  pending ??= build().catch((e: unknown) => {
    pending = null;
    throw e;
  });
  return pending;
}

/** The 24-word recovery phrase: the onboarding copy if held, else read from the key (Face ID prompt, not cached). */
export async function revealBackupPhrase(): Promise<string> {
  if (onboardingPhrase !== null) return onboardingPhrase;
  const rootKeyHex = await SecureStore.getItemAsync(ROOT_KEY, rootKeyOptions);
  if (rootKeyHex === null) throw new Error('No wallet key on this phone.');
  return rootKeyToPhrase(rootKeyHex);
}

/** Drop the in-memory phrase once the user has confirmed their backup. */
export function forgetBackupPhrase(): void {
  onboardingPhrase = null;
}
