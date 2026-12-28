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
const countedThisSession = new Set<string>();
const settling = new Map<string, Promise<void>>();
let updates = Promise.resolve();
let active = 0;

// Never hold the write queue across a wallet or network call.
async function update<T>(fn: () => Promise<T>): Promise<T> {
  active++;
  const result = updates.then(fn);
  updates = result.then(() => {}, () => {});
  try { return await result; } finally { active--; }
}

type PendingRecord = SponsorPayment & { attempts: number };

function record(p: SponsorPayment, attempts: number) {
  const { tx, derivationPrefix, derivationSuffix, senderIdentityKey, outputIndex } = p;
  return { tx, derivationPrefix, derivationSuffix, senderIdentityKey, outputIndex, attempts, network: chain() };
}

function paymentKey(p: SponsorPayment) {
  return JSON.stringify(record(p, 0));
}

function parse(value: unknown): PendingRecord | null {
  if (!value || typeof value !== 'object') return null;
  const r = value as Record<string, unknown>;
  if (r.version !== undefined) throw new Error('Unsupported sponsorship record.');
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

async function readQueue(): Promise<PendingRecord[]> {
  const raw = await sealedGet('pendingSponsor');
  if (raw === null) return [];
  let value: unknown;
  try { value = JSON.parse(raw); } catch { value = null; }
  const items = Array.isArray(value) ? value : [value];
  const records = items.map(parse).filter((p): p is PendingRecord => p !== null);
  if (!records.length) await sealedDelete('pendingSponsor');
  return records;
}

async function saveQueue(queue: PendingRecord[]) {
  if (!queue.length) return sealedDelete('pendingSponsor');
  const records = queue.map(p => record(p, p.attempts));
  // Keep the existing single-payment representation for older installations.
  await sealedSet('pendingSponsor', JSON.stringify(records.length === 1 ? records[0] : records));
}

export function holdSponsorPayment(p: SponsorPayment): Promise<void> {
  return update(async () => {
    const queue = await readQueue();
    if (queue.some(item => paymentKey(item) === paymentKey(p))) return;
    await saveQueue([...queue, record(p, 0)]);
  });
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
  return update(async () => (await readQueue()).length > 0);
}

/** True once after a pending payment was given up on; home shows a notice. */
export function takeDroppedNotice(): boolean {
  const d = dropped;
  dropped = false;
  return d;
}

async function acknowledge(key: string, failed: boolean) {
  return update(async () => {
    const queue = await readQueue();
    const index = queue.findIndex(p => paymentKey(p) === key);
    if (index < 0 || (failed && countedThisSession.has(key))) return;
    const remove = !failed || ++queue[index]!.attempts >= MAX_ATTEMPTS;
    if (remove) queue.splice(index, 1);
    await saveQueue(queue);
    if (failed && remove) dropped = true;
    if (remove) countedThisSession.delete(key);
    else countedThisSession.add(key);
  });
}

async function settleOne(wallet: WalletInterface, rec: PendingRecord, key: string) {
  try {
    await acceptSponsorPayment(wallet, rec);
  } catch (e) {
    if (!isAlreadyInternalized(e)) {
      await acknowledge(key, true);
      throw e;
    }
  }
  await acknowledge(key, false);
}

/** Join only work on the same payment. A late reply cannot erase a newer one. */
export async function settleSponsorPayment(wallet: WalletInterface): Promise<void> {
  const runs = await update(async () => (await readQueue()).map(rec => {
    const key = paymentKey(rec);
    const existing = settling.get(key);
    if (existing) return existing;
    const run = settleOne(wallet, rec, key).finally(() => settling.delete(key));
    settling.set(key, run);
    return run;
  }));
  const results = await Promise.allSettled(runs);
  for (const result of results) if (result.status === 'rejected') throw result.reason;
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
  if (active || settling.size) throw new Error('A wallet payment is still in progress. Try again.');
  countedThisSession.clear();
  dropped = false;
}

/** Test-only: what a cold start does to the session state. */
export function __newSessionForTests(): void {
  countedThisSession.clear();
}
