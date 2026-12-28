import type { WalletInterface } from '@bsv/sdk';
import { CertifierUnreachable, verifyFailureMessage, type VerifyResult } from 'identity-core';
import {
  hasPendingSponsorPayment,
  holdSponsorPayment,
  isInsufficientFunds,
  settlePendingQuietly,
  settleSponsorPayment,
} from './sponsorPayment';

/**
 * Verifying screen. A pending record from earlier is settled best effort; the
 * payment from this verify is held in the keychain, reported via `onVerified`
 * (so a retry does not verify again), and must be in the wallet before success.
 * `sponsored`: null before a successful verify, else whether it carried a payment.
 */
export async function verifyStep(
  wallet: WalletInterface,
  opts: { sponsored: boolean | null; paymentKey?: string; onPayment?: (key: string) => void; verify: () => Promise<VerifyResult>; onVerified: (sponsored: boolean) => void }
): Promise<{ ok: true } | { ok: false; reason: string }> {
  let sponsored = opts.sponsored;
  let key = opts.paymentKey;
  if (sponsored === null) {
    await hasPendingSponsorPayment(); // Refuse an unreadable or incompatible queue before /verify.
    await settlePendingQuietly(wallet);
    const r = await opts.verify();
    if (!r.ok) return r;
    if (r.payment !== null) {
      try {
        key = await holdSponsorPayment(r.payment);
        opts.onPayment?.(key);
      } catch {
        throw Object.assign(new Error('Couldn’t save the sponsorship. Retry to request the same payment.'), { name: 'SponsorSaveFailed' });
      }
    }
    sponsored = r.payment !== null;
    opts.onVerified(sponsored);
  }
  if (sponsored) await settleSponsorPayment(wallet, key);
  return { ok: true };
}

/** DID screen: a pending payment is settled best effort, then the DID is created regardless. */
export async function createDidAfterSettle<T>(wallet: WalletInterface, create: (w: WalletInterface) => Promise<T>): Promise<T> {
  await settlePendingQuietly(wallet);
  return await create(wallet);
}


export const NO_FUNDS = "This wallet doesn't have funds for the DID fee yet.";
const DID_RETRY = "We couldn't create your DID. Your progress is saved, so trying again picks up where it stopped.";

/** DID screen error. No funds is final unless a sponsorship is still pending in the keychain (a retry settles it first). */
export async function didFailure(e: unknown, sponsored: boolean | null): Promise<{ title: string; retry: boolean }> {
  if (e instanceof Error && e.name === 'DidHistoryPending') {
    return { title: 'We found an unfinished digital ID. Keep this phone and check its wallet records before trying again.', retry: true };
  }
  if (e instanceof Error && e.name === 'DidSendPending') {
    return { title: 'The wallet hasn’t confirmed submission yet. Retry to send the same signed transaction.', retry: true };
  }
  if (isInsufficientFunds(e) && sponsored === false) return { title: NO_FUNDS, retry: await hasPendingSponsorPayment() };
  return { title: DID_RETRY, retry: true };
}

export const CERT_CONNECTION = "We couldn't get your certificate. Check your connection and try again.";
/**
 * The certifier refused to sign (422 `not-verified` or `claims-mismatch`). wallet-toolbox
 * 2.18's acquireCertificate drops the response body and throws this one message for both,
 * so the two cannot be told apart here.
 */
export const CERT_REFUSED = "The verification service didn't issue a certificate for this passport check. Try again to check your passport with it again.";

function certificateFailure(e: unknown): string {
  const msg = e instanceof Error ? e.message : '';
  return /No certificate received from certifier/i.test(msg) ? CERT_REFUSED : CERT_CONNECTION;
}

/**
 * Certificate screen. The certifier consumes its stored claims on every attempt, so a
 * retry runs /verify again through verifyStep: a sponsor payment that verify returns
 * (e.g. after a certifier restart) is held and settled as on the verifying screen. A
 * payment that will not settle stays held for a later settle and does not block issuance.
 */
export async function certificateStep(
  wallet: WalletInterface,
  opts: { retry: boolean; verify: () => Promise<VerifyResult>; acquire: () => Promise<string> }
): Promise<{ ok: true; serial: string } | { ok: false; title: string }> {
  if (opts.retry) {
    let verified = false;
    try {
      const v = await verifyStep(wallet, {
        sponsored: null,
        verify: opts.verify,
        onVerified: () => {
          verified = true;
        },
      });
      if (!v.ok) return { ok: false, title: verifyFailureMessage(v.reason).title };
    } catch (e) {
      if (!verified) {
        return { ok: false, title: e instanceof CertifierUnreachable ? verifyFailureMessage('unreachable').title : CERT_CONNECTION };
      }
      // Verified, but the payment did not settle: it is held in the keychain.
    }
  }
  try {
    return { ok: true, serial: await opts.acquire() };
  } catch (e) {
    // Dev only: the screen shows one generic line for every non-refusal failure.
    if (typeof __DEV__ !== 'undefined' && __DEV__) console.warn('[dev] certificate acquire failed:', (e as Error)?.name, (e as Error)?.message);
    return { ok: false, title: certificateFailure(e) };
  }
}
