/*
 * State shared by the backup flow's screens, in memory only.
 *
 * The phrase is held here between the reveal and the check, and dropped when the flow closes
 * (its layout unmounts), when the backup is confirmed, or when the flow is left. It is never
 * written anywhere.
 *
 * `after` is what asked for the backup ("scan": the home screen's Scan a document), so home can
 * carry on with it once the backup is done instead of leaving the user to find the button again.
 */

let words: string[] | null = null;
let after: 'scan' | null = null;

export function holdWords(w: string[]): void {
  words = w;
}

export function heldWords(): string[] | null {
  return words;
}

export function dropWords(): void {
  words = null;
}

export function setAfterBackup(next: 'scan' | null): void {
  after = next;
}

/** What to do now that the backup is done; returns it once. */
export function takeAfterBackup(): 'scan' | null {
  const next = after;
  after = null;
  return next;
}
