import { AuthFetch, type WalletInterface } from '@bsv/sdk';
import { CertifierUnreachable, verifyFailureMessage, type AuthFetchLike, type DidStore, type VerifyResult, type VerifyRetry } from 'identity-core';
import type { Certifier } from '../issuer/certifierChoice';
import type { FlowState } from './useFlowStore';
import { verifyStep } from './steps';
import { acceptedFunding } from './sponsorPayment';

export function serviceAuth(wallet: WalletInterface, service: Certifier): AuthFetchLike {
  const auth = new AuthFetch(wallet);
  return {
    fetch: (url, options) => auth.fetch(url, {
      ...options, expectedIdentityKey: service.identityKey, requireMutualAuth: true, allowPayments: false,
    }),
  };
}

export type SetupResult =
  | { kind: 'covered'; paymentKey: string }
  | { kind: 'existing'; did: NonNullable<FlowState['did']> }
  | { kind: 'pending'; requestId?: string }
  | { kind: 'interrupted' | 'unavailable' | 'history' | 'expired' | 'missing' }
  | { kind: 'failed'; title: string; retry: VerifyRetry };

export const retryDelays = [5000, 12000] as const;

/** A successful passport check alone never authorizes a new ID. */
export async function checkSetup(wallet: WalletInterface, opts: {
  verify: () => Promise<VerifyResult>;
  issuerKey: string;
  load: DidStore['load'];
  paymentKey?: string;
  resend?: boolean;
  onPayment: (key: string) => void;
}): Promise<SetupResult> {
  let key = opts.paymentKey;
  let verified = !!key;
  let pending: string | undefined;
  let decision: SetupResult = { kind: 'unavailable' };
  try {
    const result = await verifyStep(wallet, {
      sponsored: null,
      paymentKey: key,
      verify: async () => {
        // A local retry must not silently send passport data if storage lost a receipt.
        if (opts.paymentKey && !opts.resend) throw Object.assign(new Error(), { name: 'ReceiptMissing' });
        const response = await opts.verify();
        if (response.ok) {
          if (response.payment && response.payment.senderIdentityKey !== opts.issuerKey) {
            throw new Error('Verification service mismatch');
          }
          verified = true;
          pending = response.requestId;
        }
        return response;
      },
      onPayment: value => { key = value; opts.onPayment(value); },
      onVerified: covered => {
        if (covered && key && acceptedFunding(key)?.sender === opts.issuerKey) decision = { kind: 'covered', paymentKey: key };
      },
    });
    if (!result.ok) {
      if (result.reason === 'setup-expired') return { kind: 'expired' };
      return { kind: 'failed', ...verifyFailureMessage(result.reason) };
    }
  } catch (e) {
    if (e instanceof Error && (e.name === 'ReceiptMissing' ||
      (e.name === 'SponsorPending' && opts.paymentKey && !('verifiedPending' in e)))) return { kind: 'missing' };
    if (e instanceof CertifierUnreachable) return { kind: 'failed', ...verifyFailureMessage('unreachable') };
    if (!verified) return { kind: 'interrupted' };
    decision = e instanceof Error && e.name === 'SponsorPending' && 'verifiedPending' in e
      ? { kind: 'pending', requestId: pending } : { kind: 'interrupted' };
  }
  try {
    const did = await opts.load();
    if (did?.stage === 'done') return { kind: 'existing', did };
  } catch { return { kind: 'history' }; }
  return decision;
}
