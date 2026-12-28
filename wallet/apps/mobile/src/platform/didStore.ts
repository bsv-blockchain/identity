import { resolveHistory, unresolved, DID as key } from '../recovery/identityHistory';
import { identityIntent } from './identityIntent';
import type { WalletInterface } from '@bsv/sdk';
import { type DidStore } from 'identity-core';
import { activeDidStorage } from './wallet';
import { chain } from '../config';
import { activeGeneration, sealedGet, sealedSet } from './keyVault';
import { RecoveryPending } from './recoveryJournal';

// Existing sealed records were already encrypted under the wallet state key.
// Bind new records to the network too. A key repair can change the generation
// while preserving that same identity, so generation only scopes live jobs.
export async function didStoreForWallet(wallet?: WalletInterface): Promise<DidStore> {
  const generation = await activeGeneration();
  const network = chain();
  async function check() {
    if (!generation || chain() !== network || await activeGeneration() !== generation) throw new RecoveryPending();
  }
  const store: DidStore = {
    async recoverIssuance(description) {
      await check();
      const db = await activeDidStorage();
      if (!await db.getKeyValue(key)) return unresolved();
      const txid = await db.didAction('description', description);
      if (!txid) {
        if (await db.hasDidActions() && await db.didHistory()) return unresolved();
        return null;
      }
      const beef = await db.getValidBeefForTxid(txid);
      await check();
      if (!beef) return unresolved();
      return { txid, tx: beef.toBinaryAtomic(txid) };
    },
    async recoverDocument(field, value) {
      await check();
      const result = await (await activeDidStorage()).recoverDocument(field, value);
      await check();
      return result;
    },
    async load() {
      await check();
      const db = await activeDidStorage();
      const sealed = await sealedGet('didState');
      const subject = wallet && (await wallet.getPublicKey({ identityKey: true })).publicKey;
      const intent = subject ? await identityIntent(subject) : null;
      const { state, saved } = await resolveHistory(wallet, db, network, { sealed, intent }).catch(unresolved);
      await check();
      if (state?.stage === 'done' && (!saved || !sealed)) await store.save(state);
      return state;
    },
    async save(state) {
      await check();
      const raw = JSON.stringify({ ...state, network });
      const db = await activeDidStorage();
      await db.setKeyValue(key, raw);
      if (await db.getKeyValue(key) !== raw) return unresolved();
      await check();
      await sealedSet('didState', raw);
    },
  };
  return store;
}
