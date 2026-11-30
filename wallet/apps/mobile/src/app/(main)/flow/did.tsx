import { Stack, router } from 'expo-router';
import { createDid } from 'identity-core';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Text } from 'react-native';
import { Body, Button, Screen, TextButton, Title, useTheme } from '@/components/ui';
import { chain } from '@/config';
import { TESTNET_LABEL, txUrl } from '@/flow/explorer';
import { exitFlow } from '@/flow/exitFlow';
import { setFlow, useFlowStore } from '@/flow/useFlowStore';
import { didStore } from '@/platform/didStore';
import { loadWallet } from '@/platform/wallet';

type Created = Awaited<ReturnType<typeof createDid>>;
let creating: Promise<Created> | null = null;

/** One createDid at a time, however often the screen mounts. */
async function createOnce(): Promise<Created> {
  creating ??= loadWallet()
    .then(({ wallet }) => createDid(wallet, didStore))
    .finally(() => {
      creating = null;
    });
  return creating;
}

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
  const { did } = useFlowStore();
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await createOnce();
        if (!cancelled) setFlow({ did: r });
      } catch {
        if (!cancelled) setError("We couldn't create your DID. Your progress is saved, so trying again picks up where it stopped.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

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
          <Body color={t.error}>{error}</Body>
          <Button
            label="Try again"
            onPress={() => {
              setError(null);
              setAttempt(a => a + 1);
            }}
          />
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
