import { issuerLabels, type IssuerState } from '../recovery/issuerStatus';
import { digest, IdentityFileError, requestKeys, type FileSummary, type IdentityRecords } from '../recovery/identityFile';
import { chain } from '../config';
import { deleteState, getState, setState } from './secureStore';

// Hints only. Neither a remembered file nor an intent authorizes a restore.
// Key by wallet and chain so key repair can change the vault generation.
type Intent = { operation: string; removalHashes?: string[]; requestKeys?: string[]; requests: string[]; did?: string; unfinished: boolean; cards: string[]; file: string };
type Copy = { digest: string; created: number; checked?: number };
export type Folder = { token: string; generation: string; digest: string; saved: number };

const key = (kind: 'intent' | 'copy' | 'inspected' | 'words' | 'quiz' | 'folder' | 'warnings', subject: string) =>
  'assert.identity.' + kind + '.v1.' + digest(chain() + ':' + subject);

async function write(name: string, value: Intent | Copy | Folder | number | Record<string, string> | null) {
  const raw = value === null ? null : JSON.stringify(value);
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
      (item.removalHashes !== undefined && !hashes(item.removalHashes)) ||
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
    removalHashes: [...new Set([...(prior?.removalHashes ?? []), ...(file.removalHashes ?? [])])],
    requestKeys: [...new Set([...(prior?.requestKeys ?? []), ...(file.requestKeys ?? [])])],
    requests: [...new Set([...(prior?.requests ?? []), ...file.requests])],
    cards: [...new Set([...(prior?.cards ?? []), ...file.cards, ...(file.missingCards ?? [])])],
  });
}

export function coversIntent(intent: Intent, records: IdentityRecords, skippedCards: string[] = []) {
  if (intent.did && !records.proof) return false;
  if (intent.unfinished && !records.proof && !records.unfinishedDid) return false;
  if (intent.removalHashes?.some(hash => !records.removed?.includes(hash))) return false;
  const requests = new Set(requestKeys(records).map(digest));
  if (intent.requests.some(hash => !requests.has(hash))) return false;
  const present = new Set([...skippedCards, ...records.certificates.map(c => digest(c.signature))]);
  return intent.cards.every(hash => present.has(hash));
}

export async function finishIntent(subject: string, records: IdentityRecords, skippedCards: string[], keptRemovals: string[]) {
  const saved = await identityIntent(subject);
  if (!saved) return;
  // Only an authenticated review can override a setup exclusion for a card already here.
  const intent = { ...saved, removalHashes: saved.removalHashes?.filter(hash => !keptRemovals.includes(hash)) };
  if (coversIntent(intent, records, skippedCards)) await write(key('intent', subject), null);
  else if (skippedCards.length || keptRemovals.length) {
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
  const created = previous?.digest === file.digest ? Math.max(previous.created, file.created) : file.created;
  await write(key('copy', file.subject), { digest: file.digest, created, checked: Date.now() });
}

export async function lastCopy(subject: string): Promise<Copy | null> {
  const raw = await getState(key('copy', subject));
  return raw ? JSON.parse(raw) : null;
}

// Checking a file is independent of whether it covers the installed records.
export async function rememberInspection(file: FileSummary, matchesCurrent: boolean) {
  if (file.network !== chain()) throw new IdentityFileError('changed');
  if (matchesCurrent) await rememberCopy(file);
  await write(key('inspected', file.subject), { digest: file.digest, created: file.created, checked: Date.now() });
}

export async function lastInspection(subject: string): Promise<Copy | null> {
  const raw = await getState(key('inspected', subject));
  return raw ? JSON.parse(raw) : null;
}

export async function forgetIdentityHints(subject: string) {
  for (const kind of ['intent', 'copy', 'inspected', 'words', 'quiz', 'folder', 'warnings'] as const) await write(key(kind, subject), null);
}

export const checkedWords = (subject: string) => write(key('words', subject), Date.now());
export const checkedQuiz = (subject: string) => write(key('quiz', subject), Date.now());
export const lastQuiz = async (subject: string) => Number(await getState(key('quiz', subject)));
export const lastWords = async (subject: string) => Number(await getState(key('words', subject)));
export const setFolder = (subject: string, value: Folder | null) => write(key('folder', subject), value);
export async function savedFolder(subject: string): Promise<Folder | null> {
  const raw = await getState(key('folder', subject));
  if (!raw) return null;
  const item = JSON.parse(raw);
  if (!item?.token || typeof item.token !== 'string' || typeof item.generation !== 'string' ||
      typeof item.digest !== 'string' || !Number.isSafeInteger(item.saved)) throw new Error('Check backup folder');
  return item;
}

export async function issuerWarnings(subject: string): Promise<Record<string, string>> {
  return JSON.parse(await getState(key('warnings', subject)) ?? '{}');
}

export async function rememberWarning(subject: string, serial: string, state: IssuerState) {
  const warnings = await issuerWarnings(subject);
  if (state === 'issued') delete warnings[digest(serial)];
  else if (state !== 'unknown') warnings[digest(serial)] = issuerLabels[state];
  await write(key('warnings', subject), warnings);
}
