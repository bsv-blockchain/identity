import { Stack, router } from 'expo-router';
import { createCoveredDid } from '@/flow/setupFunding';
import { useEffect, useState } from 'react';
import { DidDetails } from '@/components/DidDetails';
import { IdCard } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { Details } from '@/components/Section';
import { Illustration } from '@/components/welcome/slides';
import { exitFlow } from '@/flow/exitFlow';
import { didFailure } from '@/flow/steps';
import { getFlow, setFlow, useFlowStore } from '@/flow/useFlowStore';
import { didStoreForWallet } from '@/platform/didStore';
import { activeDidStorage, withWalletJob, shouldCheckDidHistory } from '@/platform/wallet';

type Created = Awaited<ReturnType<typeof createCoveredDid>>;
let creating: { read: ReturnType<typeof getFlow>['read']; result: Promise<Created> } | null = null;

// Join only this passport read. Creation requires its own confirmed setup payment.
async function createOnce(): Promise<Created> {
  const flow = getFlow();
  const { read } = flow;
  if (creating) {
    if (creating.read !== read) throw new Error('A previous identity check is still finishing.');
    return creating.result;
  }
  const result = withWalletJob(async wallet => {
    const store = await didStoreForWallet(wallet);
    const storage = await activeDidStorage();
    if (getFlow().read !== read) throw new Error('Passport read changed.');
    return createCoveredDid(wallet, store, storage, flow);
  })
    .finally(() => {
      creating = null;
    });
  creating = { read, result };
  return result;
}

/**
 * Creates the did:bsv (or resumes / returns the one already made: createDid
 * persists every stage in the keychain, so a force-quit here resumes on relaunch).
 */
export default function Did() {
  const { read, sponsored, did } = useFlowStore();
  const [error, setError] = useState<{ title: string; retry: boolean } | null>(null);
  const [checkHistory, setCheckHistory] = useState(false);
  const [firstId, setFirstId] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Only after a verified passport read: a stray navigation must never mint a DID.
    const f = getFlow();
    if (f.read === null || !f.sponsored || !f.paymentKey || f.did !== null) return;
    let cancelled = false;
    (async () => {
      try {
        // The phrase restores the root, not the local DID creation record.
        const check = !firstId && await withWalletJob(async wallet =>
          await shouldCheckDidHistory() && await (await didStoreForWallet(wallet)).load() === null);
        if (check) {
          if (!cancelled) setCheckHistory(true);
          return;
        }
        if (cancelled || getFlow().read !== f.read) return;
        const r = await createOnce();
        if (!cancelled && getFlow().read === f.read) setFlow({ did: r });
      } catch (e) {
        if (cancelled) return;
        const f = await didFailure(e, getFlow().sponsored);
        if (!cancelled) setError(f);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt, firstId]);

  if (read === null || (!did && (!sponsored || !getFlow().paymentKey))) {
    return <OnboardingStep back={false} icon={IdCard} title="Scan your passport first"
      body="We need a fresh scan to set up your digital ID." primary={{ label: 'Back to home', onPress: exitFlow }} />;
  }

  if (checkHistory) {
    return (
      <OnboardingStep back={false} icon={IdCard} art={<Illustration scene="cards" compact />}
        title="Have you had a digital ID before?"
        body="There’s no digital ID on this phone. If you’re unsure, check your old phone or ask your issuer. Making a new ID won’t bring an old one back."
        primary={{ label: 'I’ve had one or I’m unsure', onPress: exitFlow }}
        secondary={{ label: 'This is my first digital ID', onPress: () => { setCheckHistory(false); setFirstId(true); } }}
      />
    );
  }

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <OnboardingStep back={false} icon={IdCard} art={<Illustration scene={error ? 'paused' : did ? 'cards' : 'check'} compact />}
        title={did ? 'Digital ID sent' : error ? 'Digital ID setup paused' : 'Creating your digital ID'}
        body={did ? 'The network may still be confirming your ID. Next, the service checks your passport request.'
          : error?.title ?? 'The service is covering setup. Creating your ID can take a minute.'}
        primary={did ? { label: 'Get my passport certificate', onPress: () => router.push('/flow/certificate') }
          : error?.retry ? { label: 'Try again', onPress: () => { setError(null); setAttempt(a => a + 1); } } : undefined}
        secondary={{ label: did || error ? 'Back to home' : 'Cancel', onPress: exitFlow }}
      >
        {did && <Details title="Digital ID details" icon={IdCard}>
          <DidDetails did={did.did} issuanceTxid={did.issuanceTxid} documentTxid={did.documentTxid} />
        </Details>}
      </OnboardingStep>
    </>
  );
}
