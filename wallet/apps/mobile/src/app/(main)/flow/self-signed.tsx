import { Stack } from 'expo-router';
import type { PassportResult } from 'expo-nfc-passport-reader';
import { certifierClaims, issueSelfSignedPassportCertificate, localDid, selfSignedClaims } from 'identity-core';
import { useEffect, useState } from 'react';
import { DidDetails } from '@/components/DidDetails';
import { StatusCard } from '@/components/StatusCard';
import { IdentityCard } from '@/components/home/IdentityCard';
import { Text } from 'react-native';
import { Body, Button, Card, Label, Screen, TextButton, Title } from '@/components/ui';
import { exitFlow } from '@/flow/exitFlow';
import { keepWithCertificate } from '@/flow/keepWithCertificate';
import { getFlow, useFlowStore } from '@/flow/useFlowStore';
import { cardFromFields } from '@/identity/card';
import { loadWallet } from '@/platform/wallet';
import { haptic } from '@/platform/haptics';

type Issued = { did: string; serial: string };

// One issuance per passport read, however often the screen mounts.
// The flow's read: the certificate's fields, the photo kept for the home card and the chip's evidence.
type Read = PassportResult;

let pending: { read: Read; result: Promise<Issued> } | null = null;

function issue(read: Read): Promise<Issued> {
  if (pending?.read !== read) {
    // Captured now: Android back can clear the flow while issuance is still running.
    const { faceCheck, aaBinding, scanned } = getFlow();
    const result = (async () => {
      const { wallet } = await loadWallet();
      const did = await localDid(wallet);
      const serial = await issueSelfSignedPassportCertificate(wallet, selfSignedClaims(read, did));
      // The card photo, any face check result and the chip's evidence, once the certificate exists.
      await keepWithCertificate(serial, { read, faceCheck, aaBinding, scanned });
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
  const { read } = useFlowStore();
  const [issued, setIssued] = useState<Issued | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const { read } = getFlow();
    if (read === null) return;
    let cancelled = false;
    issue(read).then(
      (r) => {
        if (cancelled) return;
        void haptic.success();
        setIssued(r);
      },
      () => !cancelled && setError("We couldn't sign your certificate. Try again.")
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
        <StatusCard status="working" title="Signing your certificate" text="Your wallet is signing the certificate on this phone." />
      )}
      {error !== null && (
        <>
          <StatusCard status="fail" title="Your certificate wasn't signed" text={error} />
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
          <StatusCard
            status="pass"
            title="In your wallet"
            text="Your self-signed passport certificate is in your wallet. No verification service has checked it."
          />

          {/* The card as Home will show it. */}
          <IdentityCard card={cardFromFields({ ...certifierClaims(read), paResult: 'self-signed' })} photo={read.originalFacePhoto ?? null} />

          <DidDetails did={issued.did} local serial={issued.serial} />

          <Card>
            <Label>What&apos;s next</Label>
            <Text textBreakStrategy="balanced" className="text-body text-foreground">Your card is on the Identity screen. Open it there to see every check.</Text>
            <Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">Sharing it with a business comes in a later version.</Text>
          </Card>
          <Button label="Done" onPress={exitFlow} />
        </>
      )}
      {issued === null && <TextButton label="Cancel" onPress={exitFlow} />}
    </Screen>
  );
}
