/**
 * iOS snapshots the screen for the app switcher when the app resigns active. A passport
 * flow screen (portrait, name, MRZ data) and the recovery phrase screen are covered while the
 * app is not active.
 */
export function shouldCover(appState: string, segments: readonly string[]): boolean {
  return appState !== 'active' && (segments.includes('flow') || segments.includes('recovery-phrase'));
}
