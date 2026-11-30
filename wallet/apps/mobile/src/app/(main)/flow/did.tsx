import { Stack, router } from 'expo-router';
import { createDid } from 'identity-core';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Text } from 'react-native';
import { Body, Button, Screen, TextButton, Title, useTheme } from '@/components/ui';
import { chain } from '@/config';
import { TESTNET_LABEL, txUrl } from '@/flow/explorer';
import { exitFlow } from '@/flow/exitFlow';
import { isInsufficientFunds } from '@/flow/sponsorPayment';
import { createDidAfterSettle } from '@/flow/steps';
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

const NO_FUNDS =
  'This wallet has no funds for the DID fee yet — sponsorship was already used for this passport or wallet';

function TxLink({ label, txid }: { label: string; txid: string }) {
  const t = useTheme();
  return (
    <Text
      accessibilityRole="link"
      onPress={() => Linking.openURL(txUrl(chain(), txid))}
      style={{ fontFamily: 'Chillax', fontSize: 14, color: t.primary }}
    >
      {label}: {txid.slice(0, 10)}…{txid.slice(-6)}
    </Text>
  );
}

/**
 * Creates the did:bsv (or resumes / returns the one already made: createDid
 * persists every stage in the keychain, so a force-quit here resumes on relaunch).
 */
export default function Did() {
  const t = useTheme();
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
        if (isInsufficientFunds(e) && getFlow().sponsored === false) setError({ title: NO_FUNDS, retry: false });
        else setError({ title: "We couldn't create your DID. Your progress is saved, so trying again picks up where it stopped.", retry: true });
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
      {chain() === 'test' && <Body color={t.onSurfaceMuted}>{TESTNET_LABEL}</Body>}
      {did === null && error === null && (
        <>
          <Body>Creating your DID…</Body>
          <ActivityIndicator color={t.primary} />
        </>
      )}
      {error !== null && (
        <>
          <Body color={t.error}>{error.title}</Body>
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
          <Text selectable style={{ fontFamily: 'Chillax', fontSize: 14, color: t.onSurface }}>
            {did.did}
          </Text>
          <TxLink label="Created" txid={did.issuanceTxid} />
          <TxLink label="Published" txid={did.documentTxid} />
          <Button label="Get my passport certificate" onPress={() => router.push('/flow/certificate')} />
        </>
      )}
      <TextButton label="Cancel" onPress={exitFlow} />
    </Screen>
  );
}
