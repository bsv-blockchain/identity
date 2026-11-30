import * as SecureStore from 'expo-secure-store';

// Keychain keys. Values here are secrets or wallet state: never log them.
export const ROOT_KEY = 'assert.rootKey';
/** Set once a root key has been stored, so a vanished root key (biometrics changed) is not mistaken for a fresh install. */
export const ROOT_KEY_PRESENT = 'assert.rootKeyPresent';
export const DID_STATE = 'assert.didState';
export const BACKUP_CONFIRMED = 'assert.backupConfirmed';

/** Root key: device-only, needs a passcode, and Face ID / passcode on every read. */
export const rootKeyOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
  requireAuthentication: true,
  authenticationPrompt: 'Unlock your Assert wallet',
};

/** Everything else: device-only and passcode-bound, but readable without a second Face ID prompt. */
export const stateOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
};

export function getState(key: string): Promise<string | null> {
  return SecureStore.getItemAsync(key, stateOptions);
}

export function setState(key: string, value: string): Promise<void> {
  return SecureStore.setItemAsync(key, value, stateOptions);
}
