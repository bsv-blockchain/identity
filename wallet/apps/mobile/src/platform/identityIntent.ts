import { digest, IdentityFileError, type FileSummary, type IdentityRecords } from '../recovery/identityFile';
import { chain } from '../config';
import { deleteState, getState, setState } from './secureStore';

// Hints only. Neither a remembered file nor an intent authorizes a restore.
// Key by wallet and chain so key repair can change the vault generation.
type Intent = { operation: string; requests: string[]; did?: string; unfinished: boolean; cards: string[]; file: string };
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
  if (!Array.isArray(item?.cards) || !Array.isArray(item.requests) || !item.operation || typeof item.unfinished !== 'boolean' ||
      (item.did !== undefined && !/^[a-f0-9]{64}$/.test(item.did))) throw new IdentityFileError('history');
  return item;
}

export async function rememberIntent(subject: string, file: FileSummary, operation: string) {
  if (file.subject !== subject || file.network !== chain()) throw new IdentityFileError('invalid');
  const prior = await identityIntent(subject);
  const did = file.did && digest(file.did);
  if (prior?.did && did && prior.did !== did) throw new IdentityFileError('differentId');
  await write(key('intent', subject), {
    operation, file: file.fingerprint, did: prior?.did ?? did, unfinished: !!prior?.unfinished || file.unfinishedDid,
    requests: [...new Set([...(prior?.requests ?? []), ...file.requests])],
    cards: [...new Set([...(prior?.cards ?? []), ...file.cards])],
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
  if (intent && coversIntent(intent, records, skippedCards)) await write(key('intent', subject), null);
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
