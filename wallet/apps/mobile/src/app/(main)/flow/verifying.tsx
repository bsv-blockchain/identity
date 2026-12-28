import { AuthFetch } from '@bsv/sdk';
import { Stack, router } from 'expo-router';
import { CertifierUnreachable, verifyFailureMessage, verifyPassport, type VerifyRetry } from 'identity-core';
import { useEffect, useState } from 'react';
import { StatusCard } from '@/components/StatusCard';
import { Button, Screen, TextButton, Title } from '@/components/ui';
import { exitFlow } from '@/flow/exitFlow';
import { verifyStep } from '@/flow/steps';
import { getFlow, setFlow, useFlowStore } from '@/flow/useFlowStore';
import { requireCertifier } from '@/platform/certifierStore';
import { withWalletJob } from '@/platform/wallet';

type Failure = { title: string; retry: VerifyRetry; verified?: boolean };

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
    if (e instanceof Error && (e.name === 'SponsorSaveFailed' || e.name === 'SponsorPending')) return { title: e.message, verified: true, retry: 'verify' };
    if (getFlow().sponsored !== null) return { verified: true, title: "We couldn't add the sponsorship to your wallet", retry: 'verify' };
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

  return (
    <Screen>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <Title>Checking your passport</Title>
      {failure === null ? (
        <>
          <StatusCard status="working" title="Checking your passport" text="The verification service is checking your passport's digital signature." />
        </>
      ) : (
        <>
          <StatusCard status="fail" title={failure.verified ? 'Passport verified. Payment pending' : "Your passport wasn't checked"} text={failure.title} />
          {failure.retry === 'verify' && (
            <Button
              label="Try again"
              onPress={() => {
                setFailure(null);
                setAttempt(a => a + 1);
              }}
            />
          )}
          {failure.retry === 'chip' && (
            <Button
              label="Read the chip again"
              onPress={() => {
                router.replace('/flow/chip');
                setFlow({ read: null, sponsored: null });
              }}
            />
          )}
          <TextButton label="Cancel" onPress={exitFlow} />
        </>
      )}
    </Screen>
  );
}
