import { AuthFetch } from '@bsv/sdk';
import { Stack, useLocalSearchParams } from 'expo-router';
import { acquirePassportCertificate, certifierClaims, verifyPassport, withDid } from 'identity-core';
import { useEffect, useState } from 'react';
import { IdentityCard } from '@/components/home/IdentityCard';
import { DidDetails } from '@/components/DidDetails';
import { StatusCard } from '@/components/StatusCard';
import { Text } from 'react-native';
import { Body, Button, Card, Label, Screen, TextButton, Title } from '@/components/ui';
import { exitFlow } from '@/flow/exitFlow';
import { keepWithCertificate } from '@/flow/keepWithCertificate';
import { CERT_CONNECTION, certificateStep } from '@/flow/steps';
import { getFlow, useFlowStore } from '@/flow/useFlowStore';
import { cardFromFields } from '@/identity/card';
import { requireCertifier } from '@/platform/certifierStore';
import { loadWallet } from '@/platform/wallet';
import { haptic } from '@/platform/haptics';

/**
 * Acquires the passport certificate (BRC-53 issuance). The certifier consumes its
 * stored claims on every attempt, so a retry runs /verify again first (flow/steps.ts),
 * holding and settling any sponsor payment that verify returns.
 *
 * Dev only: `?preview=1` (the test passport sheet's screen preview) shows the issued state for
 * the flow's test read without a certifier: no network, no wallet, nothing saved.
 */
export default function Certificate() {
  const { read, did } = useFlowStore();
  const params = useLocalSearchParams<{ preview?: string }>();
  const preview = __DEV__ && params.preview === '1';
  const [issuedSerial, setSerial] = useState<string | null>(null);
  const serial = preview ? PREVIEW_SERIAL : issuedSerial;
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Captured once: Android back can clear the flow while issuance is still running.
    const { read, did, faceCheck, aaBinding, scanned } = getFlow();
    if (read === null || did === null || preview) return;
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
        // The certificate is in the wallet: keep the card photo, any face check result and the chip's evidence with it.
        if (r.ok) await keepWithCertificate(r.serial, { read, faceCheck, aaBinding, scanned });
        if (cancelled) return;
        if (r.ok) {
          void haptic.success();
          setSerial(r.serial);
        } else {
          void haptic.error();
          setError(r.title);
        }
      } catch {
        if (!cancelled) setError(CERT_CONNECTION);
      }
    })();
    return () => {
      cancelled = true;
    };
    // `preview` is fixed for the screen's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        <StatusCard status="working" title="Requesting your certificate" text="The verification service is issuing your passport certificate." />
      )}
      {error !== null && (
        <>
          <StatusCard status="fail" title="Your certificate wasn't issued" text={error} />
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
          <StatusCard
            status="pass"
            title="In your wallet"
            text="Your passport certificate is in your wallet. The verification service checked your chip's signature before issuing it."
          />

          {/* The card as Home will show it. */}
          <IdentityCard card={cardFromFields(certifierClaims(read))} photo={read.originalFacePhoto ?? null} />

          <DidDetails did={did.did} issuanceTxid={did.issuanceTxid} documentTxid={did.documentTxid} serial={serial} />

          <Card>
            <Label>What&apos;s next</Label>
            <Text textBreakStrategy="balanced" className="text-body text-foreground">Your card is on the Identity screen. Open it there to see every check.</Text>
            <Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">Sharing it with a business comes in a later version.</Text>
          </Card>
          <Button label="Done" onPress={exitFlow} />
        </>
      )}
    </Screen>
  );
}

/** The serial the dev preview shows. Not a real certificate. */
const PREVIEW_SERIAL = 'preview-not-a-real-certificate';
