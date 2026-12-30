import { Stack } from 'expo-router';
import { certifierClaims, issueSelfSignedPassportCertificate, localDid, selfSignedClaims, type PassportRead } from 'identity-core';
import { useEffect, useState } from 'react';
import { DidDetails } from '@/components/DidDetails';
import { CertificateProgress, CertificateResult } from '@/components/flow/CertificateResult';
import { Body, Screen, TextButton, Title } from '@/components/ui';
import { exitFlow } from '@/flow/exitFlow';
import { keepWithCertificate } from '@/flow/keepWithCertificate';
import { getFlow, useFlowStore } from '@/flow/useFlowStore';
import { cardFromFields } from '@/identity/card';
import { withWalletJob } from '@/platform/wallet';
import { haptic } from '@/platform/haptics';

type Issued = { did: string; serial: string };

// One issuance per passport read, however often the screen mounts.
// The flow's read: the certificate's fields plus the photo kept for the home card.
type Read = PassportRead & { originalFacePhoto?: string };

const pending = new WeakMap<Read, Promise<Issued>>();

function issue(read: Read): Promise<Issued> {
  const running = pending.get(read);
  if (running) return running;
  const { faceCheck } = getFlow();
  const result = withWalletJob(async wallet => {
    const did = await localDid(wallet);
    const serial = await issueSelfSignedPassportCertificate(wallet, selfSignedClaims(read, did));
    if (getFlow().read === read) await keepWithCertificate(serial, { read, faceCheck });
    return { did, serial };
  });
  pending.set(read, result);
  void result.catch(() => pending.delete(read));
  return result;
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
        if (cancelled || getFlow().read !== read) return;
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
    <>
      <Stack.Screen options={{ gestureEnabled: false }} />
      {issued !== null ? (
        <CertificateResult card={cardFromFields({ ...certifierClaims(read), paResult: 'self-signed' })} photo={read.originalFacePhoto ?? null}>
          <DidDetails did={issued.did} local serial={issued.serial} />
        </CertificateResult>
      ) : (
        <CertificateProgress local error={error} retry={() => { setError(null); setAttempt(a => a + 1); }} />
      )}
    </>
  );
}
