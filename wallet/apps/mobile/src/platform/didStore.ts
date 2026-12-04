import type { DidCreationState, DidStore } from 'identity-core';
import { DID_STATE, getState, setState } from './secureStore';

/** Persists DID creation progress so `createDid` resumes after a crash without a Face ID prompt. */
export const didStore: DidStore = {
  async load() {
    const raw = await getState(DID_STATE);
    return raw === null ? null : (JSON.parse(raw) as DidCreationState);
  },
  async save(s) {
    await setState(DID_STATE, JSON.stringify(s));
  },
};
