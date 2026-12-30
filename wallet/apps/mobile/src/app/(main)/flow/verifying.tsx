import { AuthFetch } from '@bsv/sdk';
import { Stack, router } from 'expo-router';
import { CertifierUnreachable, verifyFailureMessage, verifyPassport, type VerifyRetry } from 'identity-core';
import { useEffect, useState } from 'react';
import { CreditCard, ShieldCheck } from '@/components/icons';
import { Illustration } from '@/components/welcome/slides';
import { OnboardingStep } from '@/components/OnboardingStep';
import { Body, Button, Card, Label } from '@/components/ui';
import { exitFlow } from '@/flow/exitFlow';
import { verifyStep } from '@/flow/steps';
import { getFlow, setFlow, useFlowStore } from '@/flow/useFlowStore';
import { requireCertifier } from '@/platform/certifierStore';
import { didStoreForWallet } from '@/platform/didStore';
import { withWalletJob } from '@/platform/wallet';

type Failure = {
  title: string;
  retry: VerifyRetry;
  verified?: boolean;
  option?: 'existing' | 'funds';
  existing?: ReturnType<typeof getFlow>['did'];
  read?: ReturnType<typeof getFlow>['read'];
};

/**
 * Sends the read to the certifier (`/verify`) once, keeps any sponsor payment in
 * the keychain before internalizing it, then internalizes (flow/steps.ts). After a
 * successful verify, "Try again" only retries the internalize.
 */
async function verifyAndAccept(): Promise<Failure | null> {
  const { read } = getFlow();
  if (read === null) return { title: 'Read your passport chip first', retry: 'chip' };
  try {
    return await withWalletJob(async wallet => {
      const { url } = await requireCertifier();
      const r = await verifyStep(wallet, {
        sponsored: getFlow().sponsored,
        paymentKey: getFlow().paymentKey,
        onPayment: paymentKey => { if (getFlow().read === read) setFlow({ paymentKey }); },
        verify: () => verifyPassport(new AuthFetch(wallet), url, read),
        onVerified: sponsored => { if (getFlow().read === read) setFlow({ sponsored }); },
      });
      return r.ok ? null : verifyFailureMessage(r.reason);
    });
  } catch (e) {
    if (e instanceof CertifierUnreachable) return verifyFailureMessage('unreachable');
    if (e instanceof Error && e.name === 'SponsorPending' && 'verifiedPending' in e) {
      const failure: Failure = { title: 'Try again later or contact your issuer about the payment. Never send your recovery words.', verified: true, retry: 'verify', read };
      try {
        return await withWalletJob(async wallet => {
          const state = await (await didStoreForWallet(wallet)).load();
          if (state?.stage === 'done') return { ...failure, option: 'existing' as const, existing: state };
          const { outputs } = await wallet.listOutputs({ basket: 'default', limit: 100 });
          if (outputs.some(output => output.spendable && output.satoshis > 0) || state?.stage === 'document-signed') {
            return { ...failure, option: 'funds' as const };
          }
          return failure;
        });
      } catch {
        return { ...failure, title: 'Keep this phone. We couldn’t check your digital ID history or balance. Retry or contact your issuer.' };
      }
    }
    if (e instanceof Error && (e.name === 'SponsorStoragePending' || e.name === 'SponsorSettlementPending')) {
      return { title: e.message, verified: !!getFlow().paymentKey || 'verified' in e, retry: 'verify' };
    }
    if (e instanceof Error && (e.name === 'SponsorSaveFailed' || e.name === 'SponsorPending')) return { title: e.message, verified: true, retry: 'verify' };
    if (getFlow().paymentKey || getFlow().sponsored !== null) return { verified: true, title: "We couldn't add the sponsorship to your wallet", retry: 'verify' };
    return { title: e instanceof Error ? e.message : "We couldn't verify this passport", retry: 'verify' };
  }
}

let running: { read: ReturnType<typeof getFlow>['read']; result: Promise<Failure | null> } | null = null;

/** One run at a time, so a remount or a double effect run cannot verify or internalize twice. */
function runOnce(): Promise<Failure | null> {
  const read = getFlow().read;
  if (running) {
    if (running.read === read) return running.result;
    return Promise.resolve({ title: 'The previous check is still finishing. Try again shortly.', retry: 'verify' });
  }
  const result = verifyAndAccept().finally(() => { running = null; });
  running = { read, result };
  return result;
}

export default function Verifying() {
  const { read } = useFlowStore();
  const [failure, setFailure] = useState<Failure | null>(null);
  const [review, setReview] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (getFlow().read === null) return;
    let cancelled = false;
    const current = getFlow().read;
    runOnce().then(f => {
      if (cancelled || getFlow().read !== current) return;
      if (f === null) router.replace('/flow/did');
      else setFailure(f);
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // Only after "Read the chip again" (or a stray deep link): nothing to verify here.
  if (read === null) return null;

  const option = failure?.read === read ? failure.option : undefined;
  const paying = option === 'funds' && review;
  const retry = () => {
    setReview(false);
    setFailure(null);
    setAttempt(a => a + 1);
  };

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <OnboardingStep back={false} icon={option ? CreditCard : ShieldCheck}
        art={<Illustration scene={option ? 'cards' : 'check'} compact />}
        title={!failure ? 'Checking your passport' : paying ? 'Pay from your wallet?'
          : option === 'existing' ? 'Use your existing ID?' : failure.verified ? 'Waiting for payment' : 'Passport check paused'}
        body={!failure ? 'The service is checking the signature on your passport chip.'
          : paying ? 'You can pay to create your digital ID instead of waiting for a sponsor.'
            : option === 'existing' ? 'Your passport passed the check. This phone already has a digital ID. Using it avoids paying to create another one.'
              : option === 'funds' ? 'Your passport passed the check. The sponsor payment hasn’t arrived. You can try again later, but payment isn’t guaranteed.'
                : failure.title}
        info={option ? { title: 'What if payment doesn’t arrive?', body: 'You can try again later or contact your issuer about the payment. Never send anyone your recovery words.' } : undefined}
        inlineActions={paying}
        primary={option ? {
          label: option === 'existing' ? 'Use existing ID' : paying ? 'Use my balance and continue' : 'Review payment',
          onPress: () => {
            if (getFlow().read !== read || failure?.read !== read) return;
            if (option === 'funds' && !review) return setReview(true);
            setFlow({ sponsored: false, did: failure.existing ?? null });
            router.replace('/flow/did');
          },
        } : failure?.retry === 'verify' ? { label: 'Try again', onPress: retry }
          : failure?.retry === 'chip' ? { label: 'Read the chip again', onPress: () => {
            router.replace('/flow/chip');
            setFlow({ read: null, sponsored: null });
          } } : undefined}
        secondary={failure ? { label: paying ? 'Go back without paying' : option ? 'Wait and return home' : 'Cancel',
          onPress: paying ? () => setReview(false) : exitFlow } : undefined}>
        {paying && <Card>
          <Label>Network fees</Label>
          <Body>Fees vary. Assert can’t show the total before you agree.</Body>
          <Label>Amount that may be locked</Label>
          <Body>1 satoshi may stay in your digital ID. You won’t be able to spend it.</Body>
        </Card>}
        {option && !paying && failure?.retry === 'verify' && <Button variant="secondary" label="Check payment again" onPress={retry} />}
      </OnboardingStep>
    </>
  );
}
