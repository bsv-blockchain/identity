import { PrivateKey, ProtoWallet, type WalletInterface } from '@bsv/sdk';
import { phraseToRootKey } from 'identity-core';
import { chain } from '../config';
import { IdentityFileError, makeIdentityFile, readIdentityFile } from '../recovery/identityFile';
import { collectRecords, importRecords, type Review } from '../recovery/identityRecords';
import { didStoreForWallet } from './didStore';
import { coversIntent, finishIntent, identityIntent, rememberCopy } from './identityIntent';
import { sealedGet } from './keyVault';
import { resolveHistory } from '../recovery/identityHistory';
import { activeDidStorage, withIdentityRecords, withWalletJob } from './wallet';

// No installed wallet or persistent writes during preflight on a new phone.
export async function checkFileWords(raw: string, phrase: string) {
  const temporary = new ProtoWallet(new PrivateKey(phraseToRootKey(phrase), 'hex'));
  return (await readIdentityFile(temporary as unknown as WalletInterface, chain(), raw)).summary;
}

async function hints(wallet: WalletInterface) {
  const subject = (await wallet.getPublicKey({ identityKey: true })).publicKey;
  return { sealed: await sealedGet('didState'), intent: await identityIntent(subject) };
}

export async function currentRecords(wallet: WalletInterface) {
  const db = await activeDidStorage();
  const context = await hints(wallet);
  const { state, unfinished } = await resolveHistory(wallet, db, chain(), { ...context, allowPartial: true });
  const result = await collectRecords(wallet, db, state, unfinished);
  if (context.intent && !coversIntent(context.intent, result.records)) throw new IdentityFileError('history');
  return result;
}

export function exportIdentity(live: () => boolean) {
  return withIdentityRecords('Save encrypted identity records', live, async wallet => {
    const { records } = await currentRecords(wallet);
    return makeIdentityFile(wallet, chain(), records);
  });
}

async function preview(wallet: WalletInterface, raw: string, active: () => boolean) {
  const result = await importRecords(wallet, await activeDidStorage(), chain(), raw, await hints(wallet), active, 'preview');
  return result.summary;
}

export function previewAfterRestore(raw: string) {
  return withWalletJob(wallet => preview(wallet, raw, () => true));
}

export function inspectIdentity(raw: string, live: () => boolean) {
  return withIdentityRecords('Check this identity file', live, async (wallet, _db, active) => {
    const summary = await preview(wallet, raw, active);
    if (active()) await rememberCopy(summary);
    return summary;
  });
}

export function restoreIdentity(raw: string, review: Review, live: () => boolean) {
  return withIdentityRecords('Restore identity records', live, async (wallet, db, active) => {
    const store = await didStoreForWallet(wallet);
    const { did, summary, checked } = await importRecords(wallet, db, chain(), raw, await hints(wallet), active, review);
    if (did && active()) await store.save(did);
    if (checked && active()) {
      await rememberCopy(summary);
      await finishIntent(summary.subject, checked);
    }
    return summary;
  });
}
