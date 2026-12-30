const PHRASE_SCREENS = ['recovery-phrase', 'backup', 'confirm-backup', 'check-backup', 'restore', 'move-wallet', 'exposed', 'restore-file', 'assisted-pilot', 'assisted-trial', 'identity-file', 'automatic-copies'];

/** A passport flow screen (portrait, name, MRZ data) or a screen that shows or takes the recovery phrase. */
export function isSensitiveScreen(segments: readonly string[]): boolean {
  return segments.includes('flow') || segments.some((s) => PHRASE_SCREENS.includes(s));
}

/**
 * iOS snapshots the screen for the app switcher when the app resigns active, so a sensitive
 * screen is covered while the app is not active. Android captures its recents thumbnail before
 * a cover can render; there FLAG_SECURE (isSensitiveScreen) does the job instead.
 */
export function shouldCover(appState: string, segments: readonly string[]): boolean {
  return appState !== 'active' && isSensitiveScreen(segments);
}
