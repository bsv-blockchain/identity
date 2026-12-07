const PHRASE_SCREENS = ['recovery-phrase', 'backup', 'confirm-backup', 'restore'];

/**
 * iOS snapshots the screen for the app switcher when the app resigns active. A passport
 * flow screen (portrait, name, MRZ data) and every screen that shows or takes the recovery
 * phrase are covered while the app is not active.
 */
export function shouldCover(appState: string, segments: readonly string[]): boolean {
  return appState !== 'active' && (segments.includes('flow') || segments.some((s) => PHRASE_SCREENS.includes(s)));
}
