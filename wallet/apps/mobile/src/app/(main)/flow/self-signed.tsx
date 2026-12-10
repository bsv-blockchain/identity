import { Stack } from 'expo-router';
import { certifierClaims, issueSelfSignedPassportCertificate, localDid, selfSignedClaims, type PassportRead } from 'identity-core';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { StatusGlyph } from '@/components/CheckRow';
import { IdentityCard } from '@/components/home/IdentityCard';
import { Body, Button, Screen, Spinner, TextButton, Title, Value } from '@/components/ui';
import { exitFlow } from '@/flow/exitFlow';
import { getFlow, useFlowStore } from '@/flow/useFlowStore';
import { cardFromFields } from '@/identity/card';
import { savePortrait } from '@/identity/portrait';
import { loadWallet } from '@/platform/wallet';

type Issued = { did: string; serial: string };

// One issuance per passport read, however often the screen mounts.
// The flow's read: the certificate's fields plus the photo kept for the home card.
type Read = PassportRead & { originalFacePhoto?: string };

let pending: { read: Read; result: Promise<Issued> } | null = null;

function issue(read: Read): Promise<Issued> {
  if (pending?.read !== read) {
    const result = (async () => {
      const { wallet } = await loadWallet();
      const did = await localDid(wallet);
      const serial = await issueSelfSignedPassportCertificate(wallet, selfSignedClaims(read, did));
      // Kept for the home card once the certificate exists. Best effort: initials otherwise.
      await savePortrait(serial, read.originalFacePhoto).catch(() => undefined);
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
      (r) => !cancelled && setIssued(r),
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
        <>
          <Body>Signing your certificate on this phone…</Body>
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
              setAttempt((a) => a + 1);
            }}
          />
        </>
      )}
      {issued !== null && (
        <>
          <View className="flex-row items-start gap-3 rounded-2xl border border-border bg-card p-4">
            <View className="size-9 items-center justify-center rounded-full bg-positive/15">
              <StatusGlyph status="pass" size={16} />
            </View>
            <View className="min-w-0 flex-1 gap-0.5">
              <Text className="text-[15px] font-medium text-foreground">In your wallet</Text>
              <Text className="text-[13px] leading-relaxed text-muted-foreground">
                Your self-signed passport certificate is in your wallet. No verification service has checked it.
              </Text>
            </View>
          </View>

          {/* The card as Home will show it. */}
          <IdentityCard card={cardFromFields({ ...certifierClaims(read), paResult: 'self-signed' })} photo={read.originalFacePhoto ?? null} />

          <View className="gap-3 rounded-2xl border border-border bg-card p-4">
            <View className="gap-0.5">
              <Text className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Your local DID</Text>
              <Value>{issued.did}</Value>
              <Text className="text-[12px] text-muted-foreground">A did:key made on this phone, not on the blockchain.</Text>
            </View>
            <View className="gap-0.5">
              <Text className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Serial number</Text>
              <Value small>{issued.serial}</Value>
            </View>
          </View>
          <Button label="Done" onPress={exitFlow} />
        </>
      )}
      {issued === null && <TextButton label="Cancel" onPress={exitFlow} />}
    </Screen>
  );
}
