import { digest, IdentityFileError, type FileSummary, type IdentityRecords } from '../recovery/identityFile';
import { chain } from '../config';
import { deleteState, getState, setState } from './secureStore';

// Hints only. Neither a remembered file nor an intent authorizes a restore.
// Key by wallet and chain so key repair can change the vault generation.
type Intent = { operation: string; requestKeys?: string[]; requests: string[]; did?: string; unfinished: boolean; cards: string[]; file: string };
type Copy = { digest: string; created: number };
const key = (kind: 'intent' | 'copy' | 'inspected', subject: string) =>
  'assert.identity.' + kind + '.v1.' + digest(chain() + ':' + subject);

async function write(name: string, value: Intent | Copy | null) {
  const raw = value && JSON.stringify(value);
  if (raw === null) await deleteState(name);
  else await setState(name, raw);
  if (await getState(name) !== raw) throw new IdentityFileError('changed');
}

export async function identityIntent(subject: string): Promise<Intent | null> {
  const raw = await getState(key('intent', subject));
  if (raw === null) return null;
  const item = JSON.parse(raw);
  const hashes = (values: unknown) => Array.isArray(values) && values.every(h => typeof h === 'string' && /^[a-f0-9]{64}$/.test(h));
  if (!hashes(item?.cards) || !hashes(item.requests) || !item.operation || typeof item.unfinished !== 'boolean' ||
      (item.requestKeys !== undefined && (!Array.isArray(item.requestKeys) || item.requestKeys.some((k: unknown) =>
        typeof k !== 'string' || !/^assert\.issuance\.v1\.[a-f0-9]{64}$/.test(k) || !item.requests.includes(digest(k))))) ||
      (item.did !== undefined && !/^[a-f0-9]{64}$/.test(item.did))) throw new IdentityFileError('history');
  return item;
}

export async function rememberIntent(subject: string, file: FileSummary, operation: string) {
  if (file.subject !== subject || file.network !== chain()) throw new IdentityFileError('invalid');
  const prior = await identityIntent(subject);
  const did = file.did ? digest(file.did) : file.expectedDid;
  if (prior?.did && did && prior.did !== did) throw new IdentityFileError('differentId');
  await write(key('intent', subject), {
    operation, file: file.fingerprint, did: prior?.did ?? did, unfinished: !!prior?.unfinished || file.unfinishedDid,
    requestKeys: [...new Set([...(prior?.requestKeys ?? []), ...(file.requestKeys ?? [])])],
    requests: [...new Set([...(prior?.requests ?? []), ...file.requests])],
    cards: [...new Set([...(prior?.cards ?? []), ...file.cards, ...(file.missingCards ?? [])])],
  });
}

export function coversIntent(intent: Intent, records: IdentityRecords, skippedCards: string[] = []) {
  if (intent.did && !records.proof) return false;
  if (intent.unfinished && !records.proof && !records.unfinishedDid) return false;
  const requests = new Set([...(records.pending ?? []), ...(records.receipts ?? []).map(r => r.key)].map(digest));
  if (intent.requests.some(hash => !requests.has(hash))) return false;
  const present = new Set([...skippedCards, ...records.certificates.map(c => digest(c.signature))]);
  return intent.cards.every(hash => present.has(hash));
}

export async function finishIntent(subject: string, records: IdentityRecords, skippedCards: string[]) {
  const intent = await identityIntent(subject);
  if (!intent) return;
  if (coversIntent(intent, records, skippedCards)) await write(key('intent', subject), null);
  else if (skippedCards.length) {
    await write(key('intent', subject), { ...intent, cards: intent.cards.filter(hash => !skippedCards.includes(hash)) });
  }
}

// The holder may leave out optional cards. A missing ID and references
// to unresolved issuance must still survive that choice.
export async function acknowledgeMissingCards(subject: string, records: IdentityRecords) {
  const intent = await identityIntent(subject);
  if (!intent || !records.missingCards?.length) throw new IdentityFileError('review');
  const remaining = { ...intent, cards: [] };
  const stillPending = ((intent.did || intent.unfinished) && !records.proof) || !coversIntent(remaining, records);
  await write(key('intent', subject), stillPending ? remaining : null);
}

export async function rememberCopy(file: FileSummary) {
  if (file.network !== chain()) throw new IdentityFileError('changed');
  if (file.pending) return;
  const previous = await lastCopy(file.subject);
  if (previous?.digest === file.digest && previous.created >= file.created) return;
  await write(key('copy', file.subject), { digest: file.digest, created: file.created });
}

export async function lastCopy(subject: string): Promise<Copy | null> {
  const raw = await getState(key('copy', subject));
  return raw ? JSON.parse(raw) : null;
}

// Checking a file is independent of whether it covers the installed records.
export async function rememberInspection(file: FileSummary, matchesCurrent: boolean) {
  if (file.network !== chain()) throw new IdentityFileError('changed');
  if (matchesCurrent) await rememberCopy(file);
  await write(key('inspected', file.subject), { digest: file.digest, created: file.created });
}

export async function lastInspection(subject: string): Promise<Copy | null> {
  const raw = await getState(key('inspected', subject));
  return raw ? JSON.parse(raw) : null;
}

export async function forgetIdentityHints(subject: string) {
  for (const kind of ['intent', 'copy', 'inspected'] as const) await write(key(kind, subject), null);
}
