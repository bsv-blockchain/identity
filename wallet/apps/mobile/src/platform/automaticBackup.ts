import { Directory } from 'expo-file-system';
import { Platform } from 'react-native';
import { bookmarkFolder, saveBackup } from '../../modules/assert-keystore';
import { backupName, writeIdentityFile } from '../recovery/filePicker';
import { chain } from '../config';
import { makeIdentityFile, recordDigest } from '../recovery/identityFile';
import { currentRecords } from './identityBackup';
import { identityIntent, lastCopy, lastInspection, lastWords, rememberCopy, savedFolder, setFolder } from './identityIntent';
import { backupStatus } from './backupGate';
import { activeGeneration } from './keyVault';
import { sessionLocked, withIdentityRecords, withWalletJob } from './wallet';
import { nextStep } from '../recovery/readiness';

async function write(token: string, raw: string) {
  if (Platform.OS === 'ios') return saveBackup(token, backupName(raw), raw);
  if (!token.startsWith('content://')) throw new Error('Choose a folder again');
  await writeIdentityFile(new Directory(token), raw);
}

export async function chooseFolder() {
  if (Platform.OS === 'ios') return bookmarkFolder();
  return (await Directory.pickDirectoryAsync()).uri;
}

function complete(snapshot: Awaited<ReturnType<typeof currentRecords>>) {
  const { records, unreviewedRemovals } = snapshot;
  return !unreviewedRemovals.length && !records.unfinishedDid && !records.pending?.length &&
    !records.missingCards?.length && !(records.expectedDid && !records.proof);
}

export function changeFolder(token: string | null, live: () => boolean) {
  return withIdentityRecords(token ? 'Allow automatic encrypted copies' : 'Stop automatic copies', live, async (wallet, _db, active) => {
    const subject = (await wallet.getPublicKey({ identityKey: true })).publicKey;
    if (!active()) throw new Error();
    if (!token) return setFolder(subject, null);
    const generation = await activeGeneration();
    const snapshot = await currentRecords(wallet);
    if (!generation || !complete(snapshot) || await identityIntent(subject)) throw new Error();
    const { raw, summary } = await makeIdentityFile(wallet, chain(), snapshot.records);
    if (summary.pending || !active()) throw new Error();
    await write(token, raw);
    if (!active()) throw new Error();
    await setFolder(subject, { token, generation, digest: summary.digest, saved: summary.created });
    await rememberCopy(summary);
  });
}

// Never prompt in the background. Only a fresh, explicit opt-in authorizes future
// encrypted writes on this wallet generation. Skip partial records and restores.
let run: Promise<unknown> | undefined;
export async function homeCheck(owner: string, live: () => boolean) {
  while (run) await run.catch(() => undefined);
  if (!live() || sessionLocked()) return;
  try {
    const job = withWalletJob(async wallet => {
      const subject = (await wallet.getPublicKey({ identityKey: true })).publicKey;
      if (subject !== owner || !live() || sessionLocked()) return;
      if (await identityIntent(subject)) return 'finish' as const;
      const snapshot = await currentRecords(wallet);
      const { records } = snapshot;
      const hasRecords = !!(records.proof || records.certificates.length || records.removed?.length);
      const expected = recordDigest(records);
      const folder = await savedFolder(subject);
      let folderFailed = false;
      if (folder && complete(snapshot) && hasRecords) {
        try {
          if (folder.generation !== await activeGeneration()) throw new Error();
          if (expected !== folder.digest) {
            const { raw, summary } = await makeIdentityFile(wallet, chain(), records);
            if (summary.pending || !live() || sessionLocked() || await identityIntent(subject)) return;
            if (!live() || sessionLocked()) return;
            await write(folder.token, raw);
            await setFolder(subject, { ...folder, digest: summary.digest, saved: summary.created });
            await rememberCopy(summary);
          }
        } catch { folderFailed = true; }
      }
      const copy = await lastCopy(subject);
      const opened = await lastInspection(subject);
      return nextStep({ resume: false, status: await backupStatus(), words: await lastWords(subject),
        hasRecords, complete: complete(snapshot), matches: copy?.digest === expected, fileCheck: opened?.digest === expected ? opened.checked : undefined, folderFailed });
    });
    run = job;
    return await job;
  } finally { run = undefined; }
}
