import { AuthFetch } from '@bsv/sdk';
import { Stack, router } from 'expo-router';
import {
  CertifierUnreachable,
  acceptSponsorPayment,
  verifyFailureMessage,
  verifyPassport,
  type SponsorPayment,
  type VerifyRetry,
} from 'identity-core';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Body, Button, Screen, TextButton, Title, useTheme } from '@/components/ui';
import { certifierUrl } from '@/config';
import { exitFlow } from '@/flow/exitFlow';
import { getFlow, setFlow, useFlowStore } from '@/flow/useFlowStore';
import { loadWallet } from '@/platform/wallet';

type Failure = { title: string; retry: VerifyRetry };

/**
 * Sends the read to the certifier (`/verify`), then accepts its sponsorship
 * payment. A payment that was verified but not yet accepted is held here, so
 * "Try again" retries only the acceptance: verifying again would not be paid twice.
 */
export default function Verifying() {
  const t = useTheme();
  const { read } = useFlowStore();
  const [failure, setFailure] = useState<Failure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const verified = useRef<{ payment: SponsorPayment | null } | null>(null);

  useEffect(() => {
    const current = getFlow().read;
    if (current === null) return;
    let cancelled = false;
    (async () => {
      try {
        const { wallet } = await loadWallet();
        if (verified.current === null) {
          const r = await verifyPassport(new AuthFetch(wallet), certifierUrl(), current);
          if (!r.ok) {
            if (!cancelled) setFailure(verifyFailureMessage(r.reason));
            return;
          }
          verified.current = { payment: r.payment };
        }
        const { payment } = verified.current;
        if (payment !== null) {
          await acceptSponsorPayment(wallet, payment);
          verified.current = { payment: null };
        }
        if (!cancelled) router.replace('/flow/did');
      } catch (e) {
        if (cancelled) return;
        if (e instanceof CertifierUnreachable) setFailure(verifyFailureMessage('unreachable'));
        else if (verified.current !== null) setFailure({ title: "We couldn't add the sponsorship to your wallet", retry: 'verify' });
        else setFailure({ title: e instanceof Error ? e.message : "We couldn't verify this passport", retry: 'verify' });
      }
    })();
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
                setFlow({ read: null });
              }}
            />
          )}
          <TextButton label="Cancel" onPress={exitFlow} />
        </>
      )}
    </Screen>
  );
}
