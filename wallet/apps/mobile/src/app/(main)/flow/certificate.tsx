import { AuthFetch } from '@bsv/sdk';
import { Stack, useLocalSearchParams } from 'expo-router';
import { acquirePassportCertificate, certifierClaims, verifyPassport, withDid } from 'identity-core';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { IdentityCard } from '@/components/home/IdentityCard';
import { StatusCard } from '@/components/StatusCard';
import { TxLink } from '@/components/TxLink';
import { Body, Button, Screen, TextButton, Title, Value } from '@/components/ui';
import { chain } from '@/config';
import { TESTNET_LABEL } from '@/flow/explorer';
import { exitFlow } from '@/flow/exitFlow';
import { CERT_CONNECTION, certificateStep } from '@/flow/steps';
import { getFlow, useFlowStore } from '@/flow/useFlowStore';
import { cardFromFields } from '@/identity/card';
import { savePortrait } from '@/identity/portrait';
import { requireCertifier } from '@/platform/certifierStore';
import { loadWallet } from '@/platform/wallet';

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
    const { read, did } = getFlow();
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

          <View className="gap-3 rounded-2xl border border-border bg-card p-4">
            <View className="gap-0.5">
              <Text className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Your DID</Text>
              <Value>{did.did}</Value>
              {chain() === 'test' && <Text className="text-[12px] text-muted-foreground">{TESTNET_LABEL}</Text>}
              <TxLink label="Created" txid={did.issuanceTxid} />
              <TxLink label="Published" txid={did.documentTxid} />
            </View>
            <View className="gap-0.5">
              <Text className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Serial number</Text>
              <Value small>{serial}</Value>
            </View>
          </View>
          <Button label="Done" onPress={exitFlow} />
        </>
      )}
    </Screen>
  );
}

/** The serial the dev preview shows. Not a real certificate. */
const PREVIEW_SERIAL = 'preview-not-a-real-certificate';
