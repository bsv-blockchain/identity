import { Hash, Transaction, Utils, type WalletInterface } from '@bsv/sdk';
import { acceptSponsorPayment, type SponsorPayment } from 'identity-core';
import { chain } from '../config';
import { sealedDelete, sealedGet, sealedSet } from '../platform/keyVault';

// Keep valid remittances until acceptance. After three failed sessions
// background settlement pauses, but the holder can still retry from Home.
const MAX_ATTEMPTS = 3;

const countedThisSession = new Set<string>();
// An acknowledgement is scoped to the current wallet session. A positive
// balance (or an unrelated older receipt) is never permission to spend.
const accepted = new Map<string, { txid: string; vout: number; sender: string }>();

export function acceptedFunding(key: string | undefined) {
  return key ? accepted.get(key) : undefined;
}
const settling = new Map<string, Promise<void>>();
let updates = Promise.resolve();
let active = 0;

// A UI deadline must never unlock the wallet or let later writes overtake this one.
async function bounded<T>(pending: Promise<T>, storage = true): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([pending, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error(storage
        ? 'We’re still saving your setup details. Keep Assert installed and try again shortly.'
        : 'We’re still checking the setup cost. Try again shortly.'),
      { name: storage ? 'SponsorStoragePending' : 'SponsorSettlementPending' })), storage ? 5000 : 15000);
    })]);
  } finally { clearTimeout(timer); }
}

// Never hold the write queue across a wallet or network call.
async function update<T>(fn: () => Promise<T>): Promise<T> {
  active++;
  const result = updates.then(fn).finally(() => { active--; });
  updates = result.then(() => {}, () => {});
  return bounded(result);
}

type PendingRecord = SponsorPayment & { attempts: number };

function record(p: SponsorPayment, attempts: number) {
  const { tx, derivationPrefix, derivationSuffix, senderIdentityKey, outputIndex } = p;
  return { tx, derivationPrefix, derivationSuffix, senderIdentityKey, outputIndex, attempts, network: chain() };
}

export function paymentKey(p: SponsorPayment) {
  return Utils.toHex(Hash.sha256(JSON.stringify(record(p, 0))));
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
    typeof r.derivationPrefix === 'string' && r.derivationPrefix.length > 0 &&
    typeof r.derivationSuffix === 'string' && r.derivationSuffix.length > 0 &&
    typeof r.senderIdentityKey === 'string' && /^0[23][a-f0-9]{64}$/i.test(r.senderIdentityKey) &&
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
  const value = JSON.stringify(records.length === 1 ? records[0] : records);
  await sealedSet('pendingSponsor', value);
  if (await sealedGet('pendingSponsor') !== value) throw new Error('Payment could not be saved.');
}

export function holdSponsorPayment(p: SponsorPayment): Promise<string> {
  return update(async () => {
    const queue = await readQueue();
    if (!parse(p) || !Transaction.fromAtomicBEEF(p.tx).outputs[p.outputIndex]?.satoshis) {
      throw new Error('Invalid sponsorship payment.');
    }
    const key = paymentKey(p);
    if (!queue.some(item => paymentKey(item) === key)) await saveQueue([...queue, record(p, 0)]);
    return key;
  });
}

export function isInsufficientFunds(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  return e.name === 'WERR_INSUFFICIENT_FUNDS' || /WERR_INSUFFICIENT_FUNDS|insufficient funds/i.test(e.message);
}

/** Whether a usable (parseable) sponsor payment is still waiting in the keychain. */
export async function hasPendingSponsorPayment(): Promise<boolean> {
  return update(async () => (await readQueue()).length > 0);
}

async function acknowledge(key: string, failed: boolean) {
  return update(async () => {
    const queue = await readQueue();
    const index = queue.findIndex(p => paymentKey(p) === key);
    if (!failed && index >= 0) {
      const payment = queue[index]!;
      accepted.set(key, { txid: Transaction.fromAtomicBEEF(payment.tx).id('hex'), vout: payment.outputIndex, sender: payment.senderIdentityKey });
    }
    if (index < 0 || (failed && countedThisSession.has(key))) return;
    if (failed) queue[index]!.attempts++;
    else queue.splice(index, 1);
    await saveQueue(queue);
    if (!failed) countedThisSession.delete(key);
    else countedThisSession.add(key);
  });
}

async function settleOne(wallet: WalletInterface, rec: PendingRecord, key: string) {
  try {
    await acceptSponsorPayment(wallet, rec);
  } catch (e) {
    // The toolbox acknowledges a duplicate through its normal merge result.
    // Error text is never proof that this wallet accepted this output.
    await acknowledge(key, true);
    throw e;
  }
  await acknowledge(key, false);
}

/** Join only work on the same payment. A late reply cannot erase a newer one. */
export async function settleSponsorPayment(wallet: WalletInterface, target?: string, automatic = false): Promise<void> {
  const runs = await update(async () => (await readQueue()).filter(rec =>
    (!automatic || rec.attempts < MAX_ATTEMPTS) && (target === undefined || paymentKey(rec) === target)
  ).map(rec => {
    const key = paymentKey(rec);
    const existing = settling.get(key);
    if (existing) return existing;
    const run = settleOne(wallet, rec, key).finally(() => settling.delete(key));
    // A delayed read may start this after the foreground caller timed out.
    void run.catch(() => {});
    settling.set(key, run);
    return run;
  }));
  if (target !== undefined && !runs.length && !accepted.has(target)) {
    throw Object.assign(new Error('Payment receipt is missing.'), { name: 'ReceiptMissing' });
  }
  const results = await bounded(Promise.allSettled(runs), false);
  for (const result of results) if (result.status === 'rejected') throw result.reason;
}

/** Best effort: for a record left from earlier, which must never block the flow. */
export async function settlePendingQuietly(wallet: WalletInterface): Promise<void> {
  // A slow prior internalization must not hold Home or a fresh verification.
  // The settling map still pins the wallet and joins any later matching call.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      settleSponsorPayment(wallet, undefined, true),
      new Promise<void>(resolve => { timer = setTimeout(resolve, 1500); }),
    ]);
  } catch {
    // Retained for manual retry.
  } finally { clearTimeout(timer); }
}

// A late payment completion must never write under the next wallet’s key.
export function resetSponsorSession(): void {
  if (active || settling.size) throw new Error('We’re still checking your ID setup. Try again shortly.');
  accepted.clear();
  countedThisSession.clear();
}

/** Test-only: what a cold start does to the session state. */
export function __newSessionForTests(): void {
  accepted.clear();
  countedThisSession.clear();
}
