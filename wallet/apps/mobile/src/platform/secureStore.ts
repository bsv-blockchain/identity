import * as SecureStore from 'expo-secure-store';

// Keychain keys. Values here are secrets or wallet state: never log them.
/** The root key in the clear, from before the vault (src/platform/keyVault.ts); only read to migrate it. */
export const LEGACY_ROOT_KEY = 'assert.rootKey';
/** Set once a root key has been stored, so a vanished root key is not mistaken for a fresh install. */
export const ROOT_KEY_PRESENT = 'assert.rootKeyPresent';
export const PILOT_HELPER = 'assert.pilotHelper.test.v1';
export const TRIAL_HELPER = 'assert.trialHelper.v1';
export const PRACTICE = 'assert.practice.v1';
export const BACKUP_CONFIRMED = 'assert.backupConfirmed';

/**
 * Root key and wallet state: this device only, and only while a passcode is
 * set (iOS deletes these items if the passcode is removed). No keychain-level
 * biometric binding: `requireAuthentication` would tie the item to the current
 * Face ID enrolment and a re-enrol would destroy the key. The user check is
 * done in the app instead (`authenticate()` in ./wallet.ts) before the key is
 * used or the phrase shown.
 */
export const stateOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
};

/**
 * The root-key presence marker outlives passcode removal, so a key that iOS
 * deleted is reported as lost instead of silently replaced.
 */
export const markerOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export function getState(key: string): Promise<string | null> {
  return SecureStore.getItemAsync(key, stateOptions);
}

export function setState(key: string, value: string): Promise<void> {
  return SecureStore.setItemAsync(key, value, stateOptions);
}

export function deleteState(key: string): Promise<void> {
  return SecureStore.deleteItemAsync(key, stateOptions);
}
