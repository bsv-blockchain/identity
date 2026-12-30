import type { BacKey, PassportResult } from 'expo-nfc-passport-reader';
import { useSyncExternalStore } from 'react';
import type { Certifier } from '../issuer/certifierChoice';
import type { MatchVerdict } from '../face/faceEmbed';

/**
 * Keep the raw passport read in memory and out of storage and logs.
 * The optional portrait is sealed for the home card. The wallet also holds
 * encrypted certificate fields during issuance and the signed credential afterward.
 * Cleared when the flow finishes and whenever home is shown (flow abandoned).
 */
export type FlowState = {
  /** Kept across chip retries so a failed read needs no rescan. */
  bacKey: BacKey | null;
  read: PassportResult | null;
  /** True only after receipt acceptance for this read. False when reusing an existing ID. */
  sponsored: boolean | null;
  paymentKey?: string;
  /** Pinned when the holder chooses Send. Retries must use that same service. */
  service?: Certifier;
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
  state = { ...state, ...(newRead ? { did: null, faceCheck: null, paymentKey: undefined, service: undefined, sponsored: null } : {}), ...patch };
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
