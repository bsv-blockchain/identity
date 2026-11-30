import type { WalletInterface } from '@bsv/sdk';
import type { VerifyResult } from 'identity-core';
import { holdSponsorPayment, settlePendingQuietly, settleSponsorPayment } from './sponsorPayment';

/**
 * Verifying screen. A pending record from earlier is settled best effort; the
 * payment from this verify is held in the keychain, reported via `onVerified`
 * (so a retry does not verify again), and must be in the wallet before success.
 * `sponsored`: null before a successful verify, else whether it carried a payment.
 */
export async function verifyStep(
  wallet: WalletInterface,
  opts: { sponsored: boolean | null; verify: () => Promise<VerifyResult>; onVerified: (sponsored: boolean) => void }
): Promise<{ ok: true } | { ok: false; reason: string }> {
  let sponsored = opts.sponsored;
  if (sponsored === null) {
    await settlePendingQuietly(wallet);
    const r = await opts.verify();
    if (!r.ok) return r;
    if (r.payment !== null) await holdSponsorPayment(r.payment);
    sponsored = r.payment !== null;
    opts.onVerified(sponsored);
  }
  if (sponsored) await settleSponsorPayment(wallet);
  return { ok: true };
}

/** DID screen: a pending payment is settled best effort, then the DID is created regardless. */
export async function createDidAfterSettle<T>(wallet: WalletInterface, create: (w: WalletInterface) => Promise<T>): Promise<T> {
  await settlePendingQuietly(wallet);
  return await create(wallet);
}
