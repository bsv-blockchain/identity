// Runtime config from EXPO_PUBLIC_* (inlined by Metro at bundle time; see README "Config").
// Read through functions so a missing value is an error on the screen that needs it, not at import.

export type Chain = 'test' | 'main';

export function chain(): Chain {
  const c = process.env.EXPO_PUBLIC_CHAIN ?? 'test';
  if (c !== 'test' && c !== 'main') throw new Error(`EXPO_PUBLIC_CHAIN must be 'test' or 'main', got '${c}'`);
  return c;
}

// The certifier (EXPO_PUBLIC_CERTIFIER_URL / _IDENTITY_KEY) is only the default for the
// Settings > Testing choice: see src/platform/certifierStore.ts.

/**
 * The opt-in face check (src/face): dev builds, and preview builds via EXPO_PUBLIC_FACE_CHECK=1
 * (eas.json). Off in production until its match bands are calibrated and it is cleared; those
 * builds also leave the model out (scripts/fetch-face-model.mjs).
 */
export function faceCheckEnabled(): boolean {
  return (typeof __DEV__ !== 'undefined' && __DEV__) || process.env.EXPO_PUBLIC_FACE_CHECK === '1';
}

// No production wallet access, even when enabled in an internal build.
export function trialEnabled(): boolean {
  return (typeof __DEV__ !== 'undefined' && __DEV__) || process.env.EXPO_PUBLIC_RECOVERY_TRIAL === '1';
}

// Test wallets only. Neither a public build nor the disposable trial flag can enable this.
export function pilotEnabled(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ && chain() === 'test' &&
    process.env.EXPO_PUBLIC_ASSISTED_PILOT === '1';
}
