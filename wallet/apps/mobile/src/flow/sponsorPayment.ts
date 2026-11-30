import type { WalletInterface } from '@bsv/sdk';
import { acceptSponsorPayment, type SponsorPayment } from 'identity-core';
import { PENDING_SPONSOR, deleteState, getState, setState } from '../platform/secureStore';

/**
 * The certifier pays once per key and per passport, to a random BRC-29 derivation:
 * a payment lost between /verify and internalizeAction is gone for good. So it is
 * written to the keychain first (payment fields only) and cleared only once the
 * wallet holds it. Every entry point calls `settleSponsorPayment` before going on.
 */
export async function holdSponsorPayment(p: SponsorPayment): Promise<void> {
  const { tx, derivationPrefix, derivationSuffix, senderIdentityKey, outputIndex } = p;
  await setState(PENDING_SPONSOR, JSON.stringify({ tx, derivationPrefix, derivationSuffix, senderIdentityKey, outputIndex }));
}

/** wallet-toolbox 2.18 merges a repeat internalize without error; this covers storages that refuse it instead. */
function isAlreadyInternalized(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /already (been )?internali[sz]ed/i.test(msg);
}

export function isInsufficientFunds(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  return e.name === 'WERR_INSUFFICIENT_FUNDS' || /WERR_INSUFFICIENT_FUNDS|insufficient funds/i.test(e.message);
}

async function settle(wallet: WalletInterface): Promise<void> {
  const raw = await getState(PENDING_SPONSOR);
  if (raw === null) return;
  try {
    await acceptSponsorPayment(wallet, JSON.parse(raw) as SponsorPayment);
  } catch (e) {
    if (!isAlreadyInternalized(e)) throw e;
  }
  await deleteState(PENDING_SPONSOR);
}

let settling: Promise<void> | null = null;

/** Internalize and clear a pending sponsor payment, if any. One run at a time. */
export function settleSponsorPayment(wallet: WalletInterface): Promise<void> {
  settling ??= settle(wallet).finally(() => {
    settling = null;
  });
  return settling;
}
