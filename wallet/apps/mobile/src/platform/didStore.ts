import type { WalletInterface } from '@bsv/sdk';
import { recoverCompletedDid, type DidCreationState, type DidStore } from 'identity-core';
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
  const key = 'assert.did.v1';
  function unresolved(): never {
    throw Object.assign(new Error('Check existing digital ID records.'), { name: 'DidHistoryPending' });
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
      // SQLCipher is written first. The sealed copy covers a missing database
      // and older installs. Never silently combine two issuance histories.
      const db = await activeDidStorage();
      const saved = await db.getKeyValue(key);
      const backup = await sealedGet('didState');
      const raw = saved ?? backup;
      if (saved && backup) {
        const a = JSON.parse(saved);
        const b = JSON.parse(backup);
        if (b.network && b.network !== network || b.issuanceTxid && b.issuanceTxid !== a.issuanceTxid ||
            b.documentTxid && b.documentTxid !== a.documentTxid ||
            a.stage === b.stage && a.description && b.description && a.description !== b.description) return unresolved();
      }
      await check();
      if (raw === null) {
        const imported = await db.getKeyValue('assert.identityProof.v1');
        const receipt = await db.getKeyValue('assert.identityImport.v1');
        const actions = await db.hasDidActions();
        if (receipt?.startsWith('did:') && !imported) return unresolved();
        if (imported && (!receipt?.startsWith('did:') || actions)) return unresolved();
        if (!imported && !actions) return null;
        const history = imported ? JSON.parse(imported) : await db.didHistory();
        if (imported && !history) return unresolved();
        if (!history) return null; // Only failed actions remain.
        if (!wallet) return unresolved();
        const recovered = await recoverCompletedDid(wallet, history).catch(unresolved);
        await check();
        await store.save(recovered);
        return recovered;
      }
      const record = JSON.parse(raw);
      if (record.network !== undefined && record.network !== network) throw new RecoveryPending();
      // An empty replacement store cannot establish that an earlier
      // request failed. Keep its sealed evidence for the original device.
      if (!saved && record.stage !== 'done' &&
          (!await db.hasDidActions() || record.stage === 'issuance-pending' || record.stage === 'document-intent')) return unresolved();
      return record as DidCreationState;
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
