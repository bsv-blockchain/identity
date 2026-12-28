import { PrivateKey, ProtoWallet, type WalletInterface } from '@bsv/sdk';
import { phraseToRootKey } from 'identity-core';
import { chain } from '../config';
import { digest, IdentityFileError, makeIdentityFile, readIdentityFile, recordDigest } from '../recovery/identityFile';
import { collectRecords, importRecords, type Review } from '../recovery/identityRecords';
import { didStoreForWallet } from './didStore';
import { acknowledgeMissingCards, finishIntent, identityIntent, rememberInspection, rememberIntent } from './identityIntent';
import { activeGeneration, sealedGet } from './keyVault';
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
  const { state, unfinished, expectedDid } = await resolveHistory(wallet, db, chain(), { ...context, allowPartial: true });
  const result = await collectRecords(wallet, db, state, unfinished);
  const { records } = result;
  if (expectedDid) records.expectedDid = expectedDid;
  if (context.intent) {
    const held = new Set(records.certificates.map(c => digest(c.signature)));
    records.missingCards = context.intent.cards.filter(hash => !held.has(hash));
    // A file checked during setup may still be waiting for its first import.
    // Carry only the opaque references, never the original request.
    const known = new Set([...(records.pending ?? []), ...(records.receipts ?? []).map(r => r.key)]);
    for (const key of context.intent.requestKeys ?? []) {
      if (!known.has(key)) (records.pending ??= []).push(key);
    }
    const guarded = new Set([...(records.pending ?? []), ...(records.receipts ?? []).map(r => r.key)].map(digest));
    if (context.intent.requests.some(hash => !guarded.has(hash))) throw new IdentityFileError('history');
  }
  return result;
}

export function finishWithAvailableCards(expected: string, live: () => boolean) {
  return withIdentityRecords('Finish with available certificates', live, async (wallet, db, active) => {
    const subject = (await wallet.getPublicKey({ identityKey: true })).publicKey;
    const { records } = await currentRecords(wallet);
    if (!active() || recordDigest(records) !== expected) throw new IdentityFileError('review');
    // Setup can supply references before the first database import.
    // Materialize the guards before clearing an optional-card reminder.
    await db.transaction(async trx => {
      for (const key of records.pending ?? []) {
        if (await db.getKeyValue(key, trx) === undefined) await db.setKeyValue('guard.' + key, '1', trx);
      }
      if (!active()) throw new IdentityFileError('changed');
    });
    if (!active()) throw new IdentityFileError('changed');
    await acknowledgeMissingCards(subject, records);
  });
}

export function exportIdentity(live: () => boolean) {
  return withIdentityRecords('Save encrypted identity records', live, async wallet => {
    const { records } = await currentRecords(wallet);
    return makeIdentityFile(wallet, chain(), records);
  });
}

export function previewAfterRestore(raw: string) {
  return withWalletJob(async wallet => {
    const result = await importRecords(wallet, await activeDidStorage(), chain(), raw, await hints(wallet), () => true, 'preview');
    return result.summary;
  });
}

export function inspectIdentity(raw: string, live: () => boolean) {
  return withIdentityRecords('Check this identity file', live, async (wallet, db, active) => {
    const { summary } = await importRecords(wallet, db, chain(), raw, await hints(wallet), active, 'preview', async file => {
      const generation = await activeGeneration();
      if (!generation || !active()) throw new IdentityFileError('changed');
      // Inspection establishes ID history without requiring every optional
      // certificate from this particular copy to be imported.
      await rememberIntent(file.subject, { ...file, cards: [], missingCards: [] }, generation);
    });
    if (active()) await rememberInspection(summary, summary.review.matchesCurrent);
    return summary;
  });
}

export function restoreIdentity(raw: string, review: Review, live: () => boolean) {
  const prompt = review.reconciled ? 'Resolve request and restore records' : 'Restore identity records';
  return withIdentityRecords(prompt, live, async (wallet, db, active) => {
    const store = await didStoreForWallet(wallet);
    const result = await importRecords(wallet, db, chain(), raw, await hints(wallet), active, review, async file => {
      const generation = await activeGeneration();
      if (!generation || !active()) throw new IdentityFileError('changed');
      await rememberIntent(file.subject, file, generation);
    });
    const { did, summary, checked, skippedCards } = result;
    if (did && active()) await store.save(did);
    if (checked && active()) {
      await rememberInspection(summary, recordDigest(checked) === summary.digest);
      await finishIntent(summary.subject, checked, skippedCards);
    }
    return summary;
  });
}
