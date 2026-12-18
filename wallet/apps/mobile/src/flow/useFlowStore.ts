import type { BacKey, PassportResult } from 'expo-nfc-passport-reader';
import type { AaBinding } from 'identity-core';
import { useSyncExternalStore } from 'react';
import type { MatchVerdict } from '../face/faceEmbed';
import type { ScannedCodeLines } from './codeLines';

/**
 * Passport flow state. In memory only, by design: the read (names, dates, SOD,
 * portrait) must never reach AsyncStorage, the keychain, a file or a log.
 * The exceptions, sealed once the certificate is issued and tied to it: the
 * portrait for the home card (src/identity/portrait.ts), and the chip's
 * evidence (src/identity/chipEvidence.ts: SOD, code lines, DG14, DG15, the
 * AA signature; never DG11 or the photo).
 * Cleared when the flow finishes and whenever home is shown (flow abandoned).
 */
export type FlowState = {
  /** Kept across chip retries so a failed read needs no rescan. */
  bacKey: BacKey | null;
  read: PassportResult | null;
  /** null until /verify succeeds for this read; then whether it came with a sponsor payment. */
  sponsored: boolean | null;
  did: { did: string; issuanceTxid: string; documentTxid: string } | null;
  /** The opt-in face check run on this read (src/face), kept with the certificate once issued. */
  faceCheck: { match: MatchVerdict; score: number } | null;
  /** What the read's Active Authentication challenge was derived from; null when the chip signed a random one. */
  aaBinding: AaBinding | null;
  /** The code lines the camera read, to compare with the chip's (flow/codeLines.ts); null when typed in. */
  scanned: ScannedCodeLines | null;
};

const EMPTY: FlowState = { bacKey: null, read: null, sponsored: null, did: null, faceCheck: null, aaBinding: null, scanned: null };

let state: FlowState = EMPTY;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of listeners) l();
}

export function getFlow(): FlowState {
  return state;
}

/**
 * A face check result and an AA binding belong to the read they came with: changing the read
 * drops whichever the patch doesn't set again. The scanned code lines belong to the scan: new
 * details (scanned or typed) drop them unless the patch sets them again.
 */
export function setFlow(patch: Partial<FlowState>): void {
  const newRead = 'read' in patch;
  state = {
    ...state,
    ...(newRead && !('faceCheck' in patch) ? { faceCheck: null } : {}),
    ...(newRead && !('aaBinding' in patch) ? { aaBinding: null } : {}),
    ...('bacKey' in patch && !('scanned' in patch) ? { scanned: null } : {}),
    ...patch,
  };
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
