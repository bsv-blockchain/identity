import { PrivateKey, ProtoWallet, type WalletInterface } from '@bsv/sdk';
import { phraseToRootKey } from 'identity-core';
import { chain } from '../config';
import { makeIdentityFile, readIdentityFile } from '../recovery/identityFile';
import { collectRecords, importRecords } from '../recovery/identityRecords';
import { didStoreForWallet } from './didStore';
import { withIdentityRecords, withWalletJob } from './wallet';

// No installed wallet or persistent writes during preflight on a new phone.
export async function checkFileWords(raw: string, phrase: string) {
  const temporary = new ProtoWallet(new PrivateKey(phraseToRootKey(phrase), 'hex'));
  return (await readIdentityFile(temporary as unknown as WalletInterface, chain(), raw)).summary;
}

export function exportIdentity(live: () => boolean) {
  return withIdentityRecords('Save encrypted identity records', live, async (wallet, db) => {
    const store = await didStoreForWallet(wallet);
    const { records } = await collectRecords(wallet, db, await store.load());
    return makeIdentityFile(wallet, chain(), records);
  });
}

// The file handed off from phrase entry was already checked before activation.
// Open it again with the installed wallet for a read-only summary. Import
// always goes through fresh authentication and full verification below.
export function previewAfterRestore(raw: string) {
  return withWalletJob(async wallet => (await readIdentityFile(wallet, chain(), raw)).summary);
}

export function inspectIdentity(raw: string, live: () => boolean) {
  return withIdentityRecords('Check this identity file', live, async wallet =>
    (await readIdentityFile(wallet, chain(), raw)).summary);
}

export function restoreIdentity(raw: string, live: () => boolean) {
  return withIdentityRecords('Restore identity records', live, async (wallet, db, active) => {
    const store = await didStoreForWallet(wallet);
    const { did, summary } = await importRecords(wallet, db, chain(), raw, await store.load(), active);
    if (did && active()) await store.save(did);
    return summary;
  });
}
