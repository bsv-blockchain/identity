import type { DidCreationState, DidStore } from 'identity-core';
import { chain } from '../config';
import { activeGeneration, sealedGet, sealedSet } from './keyVault';
import { RecoveryPending } from './recoveryJournal';

// Existing sealed records were already encrypted under the wallet state key.
// Bind new records to the network too. A key repair can change the generation
// while preserving that same identity, so generation only scopes live jobs.
export async function didStoreForWallet(): Promise<DidStore> {
  const generation = await activeGeneration();
  const network = chain();
  async function check() {
    if (!generation || chain() !== network || await activeGeneration() !== generation) throw new RecoveryPending();
  }
  return {
    async load() {
      await check();
      const raw = await sealedGet('didState');
      await check();
      if (raw === null) return null;
      const record = JSON.parse(raw);
      if (record.network !== undefined && record.network !== network) throw new RecoveryPending();
      return record as DidCreationState;
    },
    async save(state) {
      await check();
      await sealedSet('didState', JSON.stringify({ ...state, network }));
    },
  };
}
