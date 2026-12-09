/**
 * Settings copy and small helpers, ported from the prototype's app/(app)/settings/page.tsx.
 * Its devices, sharing and passcode rows are left out (0.1 has none of them), and its footer
 * and delete warning are rewritten: 0.1's data does not live only on this phone.
 */

export type Appearance = 'system' | 'light' | 'dark';

export const APPEARANCES: readonly { value: Appearance; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** A stored appearance choice; anything unknown or missing follows the phone. */
export function parseAppearance(v: string | null): Appearance {
  return v === 'light' || v === 'dark' ? v : 'system';
}

/** The identity key, shortened for a settings row; shown in full one tap away. */
export function maskKey(key: string): string {
  return key.length <= 12 ? key : `${key.slice(0, 6)}…${key.slice(-4)}`;
}

/** The footer under Delete everything: where the data is, for the Settings > Wallet storage choice. */
export function settingsFooter(storage: 'local' | 'remote'): string {
  return storage === 'local'
    ? 'Your wallet key and certificates are on this phone. If the app is removed, your recovery phrase brings back the key, not the certificates.'
    : 'Your wallet key is on this phone. Wallet data is kept on the wallet storage server, and a did:bsv you create through the certifier is recorded on the BSV blockchain.';
}

export const DELETE_COPY = {
  title: 'Delete everything?',
  body: "This removes your wallet key, the certificates kept on this phone and your DID record from this phone. Anything on a storage server or the BSV blockchain stays there, but nobody can use it without the key. Your recovery phrase brings the wallet back later; certificates that were kept on this phone are gone for good.",
  confirm: 'Delete everything',
  keep: 'Keep my wallet',
} as const;
