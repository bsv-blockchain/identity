import type { BacKey, PassportResult } from 'expo-nfc-passport-reader';
import { useSyncExternalStore } from 'react';
import type { MatchVerdict } from '../face/faceEmbed';

/**
 * Passport flow state. In memory only, by design: the read (names, dates, SOD,
 * portrait) must never reach AsyncStorage, the keychain, a file or a log.
 * The one exception is the portrait, sealed for the home card once the
 * certificate is issued (src/identity/portrait.ts).
 * Cleared when the flow finishes and whenever home is shown (flow abandoned).
 */
export type FlowState = {
  /** Kept across chip retries so a failed read needs no rescan. */
  bacKey: BacKey | null;
  read: PassportResult | null;
  /** null until /verify succeeds for this read; then whether it came with a sponsor payment. */
  sponsored: boolean | null;
  paymentKey?: string;
  did: { did: string; issuanceTxid: string; documentTxid: string } | null;
  /** The opt-in face check run on this read (src/face), kept with the certificate once issued. */
  faceCheck: { match: MatchVerdict; score: number } | null;
};

const EMPTY: FlowState = { bacKey: null, read: null, sponsored: null, did: null, faceCheck: null };

let state: FlowState = EMPTY;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of listeners) l();
}

export function getFlow(): FlowState {
  return state;
}

/** A face check result belongs to the read it was run on: changing the read drops it. */
export function setFlow(patch: Partial<FlowState>): void {
  const newRead = 'read' in patch;
  state = { ...state, ...(newRead ? { faceCheck: null, paymentKey: undefined, sponsored: null } : {}), ...patch };
  emit();
}

export function clearFlow(): void {
  if (state === EMPTY) return;
  state = EMPTY;
  emit();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useFlowStore(): FlowState {
  return useSyncExternalStore(subscribe, getFlow, getFlow);
}
