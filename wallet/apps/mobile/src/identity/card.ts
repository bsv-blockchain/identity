/**
 * What the home screen's identity card shows, ported from the prototype's
 * components/identity/identity-card.tsx and lib/assurance.ts. Pure data, no wallet access.
 *
 * The prototype's four-level meter stays, but 0.1 reaches one level only: a passport chip
 * checked with Passive Authentication. Its wording is narrower than the prototype's level 3,
 * because without Active Authentication the chip could be a copy (see certificate/detail.ts).
 */

import { country } from '../certificate/country';

export const CHIP_LEVEL = {
  level: 3,
  name: 'Chip verified',
  meaning:
    "The country that issued your passport signed the data on its chip, and that data hasn't been changed. It can't yet prove the chip is the original, or that the passport is yours.",
} as const;

/** A certificate the wallet signed itself (testing and dev phase): no level, no checks by anyone else. */
export const SELF_SIGNED = {
  name: 'Self-signed',
  meaning:
    "You signed this certificate yourself from your passport's chip data. No verification service has checked it.",
} as const;

export const UNCHECKED_ISSUER = {
  name: 'Issuer unchecked',
  meaning: 'This phone can’t confirm the issuer’s passport check. Ask the issuer whether this certificate is still accepted.',
} as const;

// A recovered certificate can be readable before this phone knows its
// issuer. Never take the assurance level from the imported fields alone.
export function heldCard(fields: Record<string, string>, cert: { certifier: string; subject: string }, known: string[]) {
  const card = cardFromFields(fields);
  if (card.selfSigned && cert.certifier === cert.subject) return card;
  if (cert.certifier !== cert.subject && known.includes(cert.certifier) &&
      fields.paResult === 'passive-authentication-passed' && fields.tier === '1') return card;
  return { ...card, selfSigned: false, issuerUnchecked: true };
}

export const UNPROVED = {
  title: 'Nothing proved yet',
  body: "Scan your passport and Assert shows you exactly what it could check, and what it couldn't.",
} as const;

/** Under "Scan a document": two lines at most, so it reads at a glance. */
export const SCAN_NOTE = 'A verification service checks your chip and keeps your ID, card number and request status.';

/** Shown with the photo after a read: it is kept on this phone once the certificate is issued (portrait.ts). */
export const PHOTO_NOTE = 'Your photo is kept on this phone, for your card. You can turn this off in Settings.';

/** Asked once, before the first chip read (identity/photoChoice.ts). */
export const PHOTO_QUESTION =
  "Assert can read the photo from your passport's chip and keep it on this phone, to show on your card. It isn't sent anywhere. You can change this later in Settings.";

/** Self-signed mode: the read is signed on the phone and the passport details are not sent anywhere. */
export const SCAN_NOTE_SELF = 'Read and signed on this phone. Your details are not sent to a verification service.';

export type IdentityCardData = {
  name: string;
  initials: string;
  document: string;
  goodUntil: string | null;
  /** The passport's expiry as YYYY-MM-DD, for the expiry state (expiryState); null when unknown. */
  expires: string | null;
  /** Issued by the holder's own wallet (paResult 'self-signed'), not by a certifier. */
  selfSigned: boolean;
  issuerUnchecked?: boolean;
  warning?: string;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The local date as YYYY-MM-DD, the form the passport's dates take. */
export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** A document date as the reader and the certificate give it (YYYY-MM-DD), for display. */
export function formatDocDate(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (m === null) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');
}

/** Signed by the holder's own wallet (Settings > Testing), not by a certifier. */
export function isSelfSigned(fields: Record<string, string | undefined>): boolean {
  return fields.paResult === 'self-signed';
}

/** The card for one certificate, from its decrypted fields. The birth date is never used. */
export function cardFromFields(fields: Record<string, string | undefined>): IdentityCardData {
  const given = titleCase(fields.givenNames ?? '');
  const surname = titleCase(fields.surname ?? '');
  const name = [given, surname].filter(Boolean).join(' ');
  const initials = [given, surname]
    .filter(Boolean)
    .map((p) => p[0])
    .join('');
  return {
    name: name || 'Passport holder',
    initials: initials || '?',
    document: fields.issuingState ? `${country(fields.issuingState).name} passport` : 'Passport',
    goodUntil: fields.documentExpiry ? formatDocDate(fields.documentExpiry) : null,
    expires: fields.documentExpiry && formatDocDate(fields.documentExpiry) !== null ? fields.documentExpiry : null,
    selfSigned: isSelfSigned(fields),
  };
}

/** How soon a passport expires counts as "soon": early enough to renew it before it lapses. */
export const EXPIRY_WARNING_DAYS = 90;

export type ExpiryState = { kind: 'valid' | 'soon' | 'expired'; days: number };

/**
 * Whether the passport behind a card is still valid, from its YYYY-MM-DD expiry and today's
 * local date: expired from the day after it, "soon" within EXPIRY_WARNING_DAYS. As the EUDI wallet
 * guidance asks, the holder sees this on the card before it matters, not after.
 */
export function expiryState(expires: string | null, now: Date): ExpiryState | null {
  if (expires === null || formatDocDate(expires) === null) return null;
  const [y, m, d] = expires.split('-').map(Number) as [number, number, number];
  const end = Date.UTC(y, m - 1, d);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((end - today) / 86_400_000);
  if (days < 0) return { kind: 'expired', days };
  return { kind: days <= EXPIRY_WARNING_DAYS ? 'soon' : 'valid', days };
}

/** The line a card or certificate shows for its expiry state. */
export function expiryLabel(state: ExpiryState, goodUntil: string | null): string {
  if (state.kind === 'expired') return goodUntil === null ? 'Passport expired' : `Passport expired on ${goodUntil}`;
  if (state.kind === 'soon') return state.days === 0 ? 'Passport expires today' : `Passport expires in ${state.days} day${state.days === 1 ? '' : 's'}`;
  return goodUntil === null ? 'Valid' : `Good until ${goodUntil}`;
}
