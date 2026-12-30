import { requireNativeModule } from 'expo-modules-core';

/**
 * Holds secrets (hex) behind the phone's own user check, enforced by the Secure Enclave /
 * Android Keystore rather than by JavaScript.
 *
 * - `protected`: biometric **or** device PIN/passcode. iOS: any device with a passcode
 *   (`.userPresence`, not invalidated by re-enrolling Face ID). Android: API 30+ with a screen
 *   lock; API 24-29 only with strong biometrics (biometric-only there).
 * - `degraded`: a screen lock exists but the OS can't gate a key (Android 24-29 without strong
 *   biometrics). Stored device-only, no per-read check.
 * - `none`: no screen lock.
 *
 * Every read of a `protected` secret asks the OS afresh; nothing reuses an earlier unlock.
 * Errors carry `code`: `cancelled` (user dismissed), `invalidated` (the key can never be used
 * again), `nocheck` (Android: no check the key accepts can run, e.g. no fingerprint enrolled or
 * no fingerprint hardware), `lockout` (temporarily locked), `unavailable` (no activity, the sensor
 * temporarily unavailable).
 */
export type KeystoreLevel = 'protected' | 'degraded' | 'none';
export type KeystoreErrorCode = 'cancelled' | 'invalidated' | 'nocheck' | 'lockout' | 'unavailable';

type Native = {
  bookmarkFolder(): Promise<string>;
  saveBackup(bookmark: string, name: string, raw: string): Promise<void>;
  recoveryDirectory(): Promise<string>;
  capability(): Promise<KeystoreLevel>;
  putSecret(alias: string, hex: string, level: 'protected' | 'degraded', prompt: string): Promise<void>;
  getSecret(alias: string, prompt: string): Promise<string | null>;
  deleteSecret(alias: string): Promise<void>;
};

const native = requireNativeModule<Native>('AssertKeystore');

function mapError(e: unknown): never {
  const code = (e as { code?: unknown })?.code;
  const err = new Error(e instanceof Error ? e.message : 'keystore error') as Error & { code: KeystoreErrorCode };
  err.code = code === 'cancelled' || code === 'invalidated' || code === 'nocheck' || code === 'lockout' ? code : 'unavailable';
  throw err;
}

export function capability(): Promise<KeystoreLevel> {
  return native.capability().catch(mapError);
}

/** Stores `hex` under `alias`, replacing any earlier one. On Android a `protected` write prompts once. */
export function putSecret(alias: string, hex: string, level: 'protected' | 'degraded', prompt: string): Promise<void> {
  return native.putSecret(alias, hex, level, prompt).catch(mapError);
}

/** The secret, after the OS check for `protected`; null when there is none. */
export function getSecret(alias: string, prompt: string): Promise<string | null> {
  return native.getSecret(alias, prompt).catch(mapError);
}

export function deleteSecret(alias: string): Promise<void> {
  return native.deleteSecret(alias).catch(mapError);
}

/** Local selection decisions must not follow a system backup onto another device. */
export function recoveryDirectory(): Promise<string> {
  return native.recoveryDirectory();
}

// iOS only. Android's system picker persists a content URI instead.
export const bookmarkFolder = () => native.bookmarkFolder();
export const saveBackup = (bookmark: string, name: string, raw: string) => native.saveBackup(bookmark, name, raw);
