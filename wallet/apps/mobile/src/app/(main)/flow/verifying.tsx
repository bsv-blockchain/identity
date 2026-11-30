import { AuthFetch } from '@bsv/sdk';
import { Stack, router } from 'expo-router';
import { CertifierUnreachable, verifyFailureMessage, verifyPassport, type VerifyRetry } from 'identity-core';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Body, Button, Screen, TextButton, Title, useTheme } from '@/components/ui';
import { certifierUrl } from '@/config';
import { exitFlow } from '@/flow/exitFlow';
import { holdSponsorPayment, settleSponsorPayment } from '@/flow/sponsorPayment';
import { getFlow, setFlow, useFlowStore } from '@/flow/useFlowStore';
import { loadWallet } from '@/platform/wallet';

type Failure = { title: string; retry: VerifyRetry };

/**
 * Sends the read to the certifier (`/verify`) once, keeps any sponsor payment in
 * the keychain before internalizing it (see flow/sponsorPayment.ts), then
 * internalizes. After a successful verify, "Try again" only retries the internalize.
 */
async function verifyAndAccept(): Promise<Failure | null> {
  const { read } = getFlow();
  if (read === null) return { title: 'Read your passport chip first', retry: 'chip' };
  try {
    const { wallet } = await loadWallet();
    await settleSponsorPayment(wallet); // anything left by an earlier kill
    if (getFlow().sponsored === null) {
      const r = await verifyPassport(new AuthFetch(wallet), certifierUrl(), read);
      if (!r.ok) return verifyFailureMessage(r.reason);
      if (r.payment !== null) await holdSponsorPayment(r.payment);
      setFlow({ sponsored: r.payment !== null });
    }
    await settleSponsorPayment(wallet);
    return null;
  } catch (e) {
    if (e instanceof CertifierUnreachable) return verifyFailureMessage('unreachable');
    if (getFlow().sponsored !== null) return { title: "We couldn't add the sponsorship to your wallet", retry: 'verify' };
    return { title: e instanceof Error ? e.message : "We couldn't verify this passport", retry: 'verify' };
  }
}

let running: Promise<Failure | null> | null = null;

/** One run at a time, so a remount or a double effect run cannot verify or internalize twice. */
function runOnce(): Promise<Failure | null> {
  running ??= verifyAndAccept().finally(() => {
    running = null;
  });
  return running;
}

export default function Verifying() {
  const t = useTheme();
  const { read } = useFlowStore();
  const [failure, setFailure] = useState<Failure | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (getFlow().read === null) return;
    let cancelled = false;
    runOnce().then(f => {
      if (cancelled) return;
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
          <Body>The verification service is checking your passport&apos;s digital signature.</Body>
          <ActivityIndicator color={t.primary} />
        </>
      ) : (
        <>
          <Body color={t.error}>{failure.title}</Body>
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
