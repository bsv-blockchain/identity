import * as SecureStore from 'expo-secure-store';
import { parseStorageChoice, serializeStorageChoice, type StorageChoice } from '../storage/choice';

// The Settings > Testing storage choice. Not a secret; stored beside the wallet state.
const KEY = 'assert.walletStorage';

/** The stored choice, or the build's EXPO_PUBLIC_WALLET_STORAGE_URL, or this phone. */
export async function loadStorageChoice(): Promise<StorageChoice> {
  const stored = await SecureStore.getItemAsync(KEY).catch(() => null);
  return parseStorageChoice(stored, process.env.EXPO_PUBLIC_WALLET_STORAGE_URL);
}

export function saveStorageChoice(c: StorageChoice): Promise<void> {
  return SecureStore.setItemAsync(KEY, serializeStorageChoice(c));
}
