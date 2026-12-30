import { serviceAuth } from '@/flow/setupCheck';
import { Stack, useLocalSearchParams } from 'expo-router';
import { resumePassportCertificate, certifierClaims, verifyPassport, withDid } from 'identity-core';
import { useEffect, useState } from 'react';
import { DidDetails } from '@/components/DidDetails';
import { CertificateProgress, CertificateResult } from '@/components/flow/CertificateResult';
import { Body, Screen, TextButton, Title } from '@/components/ui';
import { exitFlow } from '@/flow/exitFlow';
import { keepWithCertificate } from '@/flow/keepWithCertificate';
import { CERT_CONNECTION, certificateStep } from '@/flow/steps';
import { getFlow, useFlowStore } from '@/flow/useFlowStore';
import { cardFromFields } from '@/identity/card';
import { activeDidStorage, withWalletJob } from '@/platform/wallet';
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
    const { read, did, faceCheck, service } = getFlow();
    if (read === null || did === null || preview) return;
    let cancelled = false;
    const retry = attempt > 0;
    void withWalletJob(async wallet => {
      if (!service) throw new Error('Scan again to confirm the service.');
      const { url, identityKey } = service;
      const auth = serviceAuth(wallet, service);
      const r = await certificateStep(wallet, {
        retry,
        verify: () => verifyPassport(auth, url, read),
        acquire: async () => resumePassportCertificate({
          wallet, url, certifier: identityKey, auth, storage: await activeDidStorage(),
          claims: withDid(certifierClaims(read), did.did), sod: read.verification.securityObject?.sod ?? '',
        }),
      });
      // The certificate is in the wallet: keep the card photo and any face check result with it.
      if (r.ok && getFlow().read === read) await keepWithCertificate(r.serial, { read, faceCheck });
      if (cancelled || getFlow().read !== read) return;
      if (r.ok) {
        void haptic.success();
        setSerial(r.serial);
      } else {
        void haptic.error();
        setError(r.title);
      }
    }).catch(() => {
      if (!cancelled) setError(CERT_CONNECTION);
    });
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
    <>
      <Stack.Screen options={{ gestureEnabled: false }} />
      {serial !== null ? (
        <CertificateResult card={cardFromFields(certifierClaims(read))} photo={read.originalFacePhoto ?? null}>
          <DidDetails did={did.did} issuanceTxid={did.issuanceTxid} documentTxid={did.documentTxid} serial={serial} />
        </CertificateResult>
      ) : (
        <CertificateProgress error={error} retry={() => { setError(null); setAttempt(a => a + 1); }} />
      )}
    </>
  );
}

/** The serial the dev preview shows. Not a real certificate. */
const PREVIEW_SERIAL = 'preview-not-a-real-certificate';
