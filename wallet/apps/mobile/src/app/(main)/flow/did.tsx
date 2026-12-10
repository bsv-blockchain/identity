import { Stack, router } from 'expo-router';
import { createDid } from 'identity-core';
import { useEffect, useState } from 'react';
import { TxLink } from '@/components/TxLink';
import { Text, View } from 'react-native';
import { StatusCard } from '@/components/StatusCard';
import { Body, Button, Screen, TextButton, Title, Value } from '@/components/ui';
import { chain } from '@/config';
import { TESTNET_LABEL } from '@/flow/explorer';
import { exitFlow } from '@/flow/exitFlow';
import { createDidAfterSettle, didFailure } from '@/flow/steps';
import { getFlow, setFlow, useFlowStore } from '@/flow/useFlowStore';
import { didStore } from '@/platform/didStore';
import { loadWallet } from '@/platform/wallet';

type Created = Awaited<ReturnType<typeof createDid>>;
let creating: Promise<Created> | null = null;

/**
 * One createDid at a time, however often the screen mounts. A pending sponsorship
 * is internalized first (best effort: it pays the fee, but must not block).
 */
async function createOnce(): Promise<Created> {
  creating ??= loadWallet()
    .then(({ wallet }) => createDidAfterSettle(wallet, w => createDid(w, didStore)))
    .finally(() => {
      creating = null;
    });
  return creating;
}


/**
 * Creates the did:bsv (or resumes / returns the one already made: createDid
 * persists every stage in the keychain, so a force-quit here resumes on relaunch).
 */
export default function Did() {
  const { read, sponsored, did } = useFlowStore();
  const [error, setError] = useState<{ title: string; retry: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Only after a verified passport read: a stray navigation must never mint a DID.
    const f = getFlow();
    if (f.read === null || f.sponsored === null) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await createOnce();
        if (!cancelled) setFlow({ did: r });
      } catch (e) {
        if (cancelled) return;
        const f = await didFailure(e, getFlow().sponsored);
        if (!cancelled) setError(f);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (read === null || sponsored === null) {
    return (
      <Screen>
        <Title>Your DID</Title>
        <Body>This step needs a verified passport read.</Body>
        <TextButton label="Back to home" onPress={exitFlow} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <Title>Your DID</Title>
      {did === null && error === null && (
        <StatusCard status="working" title="Creating your DID" text="Your DID is being written to the blockchain. This can take a minute." />
      )}
      {error !== null && (
        <>
          <StatusCard status="fail" title="Your DID wasn't created" text={error.title} />
          {error.retry && (
            <Button
              label="Try again"
              onPress={() => {
                setError(null);
                setAttempt(a => a + 1);
              }}
            />
          )}
        </>
      )}
      {did !== null && (
        <>
          <StatusCard status="pass" title="Your DID is ready" text="It is on the blockchain. Next, the verification service issues your passport certificate." />
          <View className="gap-0.5 rounded-2xl border border-border bg-card p-4">
            <Text className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Your DID</Text>
            <Value>{did.did}</Value>
            {chain() === 'test' && <Text className="text-[12px] text-muted-foreground">{TESTNET_LABEL}</Text>}
            <TxLink label="Created" txid={did.issuanceTxid} />
            <TxLink label="Published" txid={did.documentTxid} />
          </View>
          <Button label="Get my passport certificate" onPress={() => router.push('/flow/certificate')} />
        </>
      )}
      <TextButton label="Cancel" onPress={exitFlow} />
    </Screen>
  );
}
