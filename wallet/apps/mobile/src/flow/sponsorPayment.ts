import type { WalletInterface } from '@bsv/sdk';
import { acceptSponsorPayment, type SponsorPayment } from 'identity-core';
import { chain } from '../config';
import { sealedDelete, sealedGet, sealedSet } from '../platform/keyVault';

/**
 * The certifier pays once per key and per passport, to a random BRC-29 derivation:
 * a payment lost between /verify and internalizeAction is gone for good. So it is
 * written to the keychain first (payment fields plus an attempt count, no passport
 * data) and cleared once the wallet holds it. A record that cannot be parsed is
 * deleted; one that fails in MAX_ATTEMPTS separate app sessions is dropped with a
 * home notice, so a bad record can never block the flow for good (R22).
 */
const MAX_ATTEMPTS = 3;

let dropped = false;
/** R22: a failed internalize counts at most once per app session (reset only by a cold start). */
let countedThisSession = false;

type PendingRecord = SponsorPayment & { attempts: number };

function record(p: SponsorPayment, attempts: number): string {
  const { tx, derivationPrefix, derivationSuffix, senderIdentityKey, outputIndex } = p;
  return JSON.stringify({ tx, derivationPrefix, derivationSuffix, senderIdentityKey, outputIndex, attempts, network: chain() });
}

function parse(raw: string): PendingRecord | null {
  let r: Record<string, unknown>;
  try {
    r = JSON.parse(raw);
    if (!r || typeof r !== 'object') return null;
  } catch {
    return null;
  }
  if (r.network !== undefined && r.network !== chain()) {
    throw new Error('Pending sponsorship belongs to a different network.');
  }
  const ok =
    Array.isArray(r.tx) &&
    r.tx.length > 0 &&
    r.tx.every(b => Number.isInteger(b) && (b as number) >= 0 && (b as number) <= 255) &&
    typeof r.derivationPrefix === 'string' &&
    typeof r.derivationSuffix === 'string' &&
    typeof r.senderIdentityKey === 'string' &&
    Number.isInteger(r.outputIndex) &&
    (r.outputIndex as number) >= 0;
  if (!ok) return null;
  return { ...(r as unknown as SponsorPayment), attempts: Number.isInteger(r.attempts) ? (r.attempts as number) : 0 };
}

/** Single slot: a still-pending older payment is given up (with the home notice) rather than silently replaced. */
export async function holdSponsorPayment(p: SponsorPayment): Promise<void> {
  const existing = await sealedGet('pendingSponsor');
  if (existing !== null && parse(existing) !== null) dropped = true;
  await sealedSet('pendingSponsor', record(p, 0));
}

/** wallet-toolbox 2.18 merges a repeat internalize without error; this covers storages that refuse it instead. */
function isAlreadyInternalized(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /already (been )?internali[sz]ed/i.test(msg);
}

export function isInsufficientFunds(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  return e.name === 'WERR_INSUFFICIENT_FUNDS' || /WERR_INSUFFICIENT_FUNDS|insufficient funds/i.test(e.message);
}

/** Whether a usable (parseable) sponsor payment is still waiting in the keychain. */
export async function hasPendingSponsorPayment(): Promise<boolean> {
  const raw = await sealedGet('pendingSponsor');
  return raw !== null && parse(raw) !== null;
}

/** True once after a pending payment was given up on; home shows a notice. */
export function takeDroppedNotice(): boolean {
  const d = dropped;
  dropped = false;
  return d;
}

async function settle(wallet: WalletInterface): Promise<void> {
  const raw = await sealedGet('pendingSponsor');
  if (raw === null) return;
  const rec = parse(raw);
  if (rec === null) {
    await sealedDelete('pendingSponsor');
    return;
  }
  try {
    await acceptSponsorPayment(wallet, rec);
  } catch (e) {
    if (!isAlreadyInternalized(e)) {
      if (!countedThisSession) {
        countedThisSession = true;
        const attempts = rec.attempts + 1;
        if (attempts >= MAX_ATTEMPTS) {
          await sealedDelete('pendingSponsor');
          dropped = true;
        } else {
          await sealedSet('pendingSponsor', record(rec, attempts));
        }
      }
      throw e;
    }
  }
  await sealedDelete('pendingSponsor');
}

let settling: Promise<void> | null = null;

/** Internalize and clear a pending sponsor payment, if any. One run at a time. Throws if it stays pending. */
export function settleSponsorPayment(wallet: WalletInterface): Promise<void> {
  settling ??= settle(wallet).finally(() => {
    settling = null;
  });
  return settling;
}

/** Best effort: for a record left from earlier, which must never block the flow. */
export async function settlePendingQuietly(wallet: WalletInterface): Promise<void> {
  try {
    await settleSponsorPayment(wallet);
  } catch {
    // kept for a later attempt, or dropped after MAX_ATTEMPTS
  }
}

// A late payment completion must never write under the next wallet’s key.
export function resetSponsorSession(): void {
  if (settling) throw new Error('A wallet payment is still in progress. Try again.');
  countedThisSession = false;
  dropped = false;
}

/** Test-only: what a cold start does to the session state. */
export function __newSessionForTests(): void {
  countedThisSession = false;
}
