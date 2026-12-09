import type { DidCreationState, DidStore } from 'identity-core';
import { sealedGet, sealedSet } from './keyVault';

/** Persists DID creation progress, sealed under the wallet's KEK, so `createDid` resumes after a crash. */
export const didStore: DidStore = {
  async load() {
    const raw = await sealedGet('didState');
    return raw === null ? null : (JSON.parse(raw) as DidCreationState);
  },
  async save(s) {
    await sealedSet('didState', JSON.stringify(s));
  },
};
