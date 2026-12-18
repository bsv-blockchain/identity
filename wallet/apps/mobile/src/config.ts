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
 * The opt-in face check (src/face): dev builds, and builds with EXPO_PUBLIC_FACE_CHECK=1 (eas.json:
 * preview, and production while production builds go to internal testers only). Its match bands
 * are not calibrated yet, so before a build goes beyond internal testers (a store release,
 * external TestFlight, a Play closed, open or production track) it is calibrated or the flag comes
 * off production; without the flag those builds also leave the model out
 * (scripts/fetch-face-model.mjs).
 */
export function faceCheckEnabled(): boolean {
  return (typeof __DEV__ !== 'undefined' && __DEV__) || process.env.EXPO_PUBLIC_FACE_CHECK === '1';
}
