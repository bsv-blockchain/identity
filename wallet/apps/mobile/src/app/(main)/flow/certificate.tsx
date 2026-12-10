import { AuthFetch } from '@bsv/sdk';
import { Stack } from 'expo-router';
import { acquirePassportCertificate, certifierClaims, verifyPassport, withDid } from 'identity-core';
import { useEffect, useState } from 'react';
import { Body, Button, Screen, Spinner, TextButton, Title, Value } from '@/components/ui';
import { exitFlow } from '@/flow/exitFlow';
import { CERT_CONNECTION, certificateStep } from '@/flow/steps';
import { getFlow, useFlowStore } from '@/flow/useFlowStore';
import { savePortrait } from '@/identity/portrait';
import { requireCertifier } from '@/platform/certifierStore';
import { loadWallet } from '@/platform/wallet';

/**
 * Acquires the passport certificate (BRC-53 issuance). The certifier consumes its
 * stored claims on every attempt, so a retry runs /verify again first (flow/steps.ts),
 * holding and settling any sponsor payment that verify returns.
 */
export default function Certificate() {
  const { read, did } = useFlowStore();
  const [serial, setSerial] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const { read, did } = getFlow();
    if (read === null || did === null) return;
    let cancelled = false;
    const retry = attempt > 0;
    (async () => {
      try {
        const { wallet } = await loadWallet();
        const { url, identityKey } = await requireCertifier();
        const r = await certificateStep(wallet, {
          retry,
          verify: () => verifyPassport(new AuthFetch(wallet), url, read),
          acquire: async () =>
            (await acquirePassportCertificate(wallet, url, identityKey, withDid(certifierClaims(read), did.did)))
              .serialNumber,
        });
        // The certificate is in the wallet: keep the photo for the home card. Best effort, the card
        // falls back to initials.
        if (r.ok) await savePortrait(r.serial, read.originalFacePhoto).catch(() => undefined);
        if (cancelled) return;
        if (r.ok) setSerial(r.serial);
        else setError(r.title);
      } catch {
        if (!cancelled) setError(CERT_CONNECTION);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (read === null || did === null) {
    return (
      <Screen>
        <Title>Passport certificate</Title>
        <Body>This step needs a fresh passport read.</Body>
        <TextButton label="Back to home" onPress={exitFlow} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <Title>Passport certificate</Title>
      {serial === null && error === null && (
        <>
          <Body>Requesting your certificate…</Body>
          <Spinner />
        </>
      )}
      {error !== null && (
        <>
          <Body tone="error">{error}</Body>
          <Button
            label="Try again"
            onPress={() => {
              setError(null);
              setAttempt(a => a + 1);
            }}
          />
          <TextButton label="Cancel" onPress={exitFlow} />
        </>
      )}
      {serial !== null && (
        <>
          <Body tone="success">Your passport certificate is in your wallet.</Body>
          <Value small>Serial number: {serial}</Value>
          <Button label="Done" onPress={exitFlow} />
        </>
      )}
    </Screen>
  );
}
