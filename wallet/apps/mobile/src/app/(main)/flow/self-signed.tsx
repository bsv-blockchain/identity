import { Stack } from 'expo-router';
import { issueSelfSignedPassportCertificate, localDid, selfSignedClaims, type PassportRead } from 'identity-core';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text } from 'react-native';
import { Body, Button, Screen, TextButton, Title, useTheme } from '@/components/ui';
import { exitFlow } from '@/flow/exitFlow';
import { getFlow, useFlowStore } from '@/flow/useFlowStore';
import { loadWallet } from '@/platform/wallet';

type Issued = { did: string; serial: string };

// One issuance per passport read, however often the screen mounts.
let pending: { read: PassportRead; result: Promise<Issued> } | null = null;

function issue(read: PassportRead): Promise<Issued> {
  if (pending?.read !== read) {
    const result = (async () => {
      const { wallet } = await loadWallet();
      const did = await localDid(wallet);
      const serial = await issueSelfSignedPassportCertificate(wallet, selfSignedClaims(read, did));
      return { did, serial };
    })();
    pending = { read, result };
    // A failed attempt is not kept, so Try again issues afresh.
    result.catch(() => {
      if (pending?.result === result) pending = null;
    });
  }
  return pending.result;
}

/**
 * Self-signed mode (Settings > Testing): instead of the certifier's verify, DID and certificate
 * steps, the wallet signs the passport certificate itself and the DID is a local did:key. Nothing
 * goes to a verification service and nothing is put on chain.
 */
export default function SelfSigned() {
  const t = useTheme();
  const { read } = useFlowStore();
  const [issued, setIssued] = useState<Issued | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const { read } = getFlow();
    if (read === null) return;
    let cancelled = false;
    issue(read).then(
      (r) => !cancelled && setIssued(r),
      () => !cancelled && setError("We couldn't sign your certificate. Check your connection to the wallet storage and try again.")
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (read === null) {
    return (
      <Screen>
        <Title>Self-signed certificate</Title>
        <Body>This step needs a fresh passport read.</Body>
        <TextButton label="Back to home" onPress={exitFlow} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <Title>Self-signed certificate</Title>
      {issued === null && error === null && (
        <>
          <Body>Signing your certificate on this phone…</Body>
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
              setAttempt((a) => a + 1);
            }}
          />
        </>
      )}
      {issued !== null && (
        <>
          <Body>Your self-signed passport certificate is in your wallet. No verification service has checked it.</Body>
          <Text style={{ fontFamily: 'Chillax', fontSize: 13, color: t.onSurfaceMuted }}>Your local DID (not on the blockchain)</Text>
          <Text selectable style={{ fontFamily: 'Chillax', fontSize: 14, color: t.onSurface }}>
            {issued.did}
          </Text>
          <Text selectable style={{ fontFamily: 'Chillax', fontSize: 12, color: t.onSurfaceMuted }}>
            Serial number: {issued.serial}
          </Text>
          <Button label="Done" onPress={exitFlow} />
        </>
      )}
      {issued === null && <TextButton label="Cancel" onPress={exitFlow} />}
    </Screen>
  );
}
