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
 * Where to fetch a newer signed CSCA master list after install (src/flow/masterListRefresh.ts),
 * or null to rely on the list bundled at build time. https only. Unset until hosting is decided.
 */
export function masterListUrl(): string | null {
  const u = process.env.EXPO_PUBLIC_MASTER_LIST_URL;
  if (u === undefined || u === '') return null;
  if (!u.startsWith('https://')) throw new Error('EXPO_PUBLIC_MASTER_LIST_URL must be an https URL');
  return u;
}

/**
 * The opt-in face check (src/face): dev builds, and preview builds via EXPO_PUBLIC_FACE_CHECK=1
 * (eas.json). Off in production until its match bands are calibrated and it is cleared; those
 * builds also leave the model out (scripts/fetch-face-model.mjs).
 */
export function faceCheckEnabled(): boolean {
  return (typeof __DEV__ !== 'undefined' && __DEV__) || process.env.EXPO_PUBLIC_FACE_CHECK === '1';
}
