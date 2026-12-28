import { Stack, router } from 'expo-router';
import { createDid } from 'identity-core';
import { useEffect, useState } from 'react';
import { DidDetails } from '@/components/DidDetails';
import { StatusCard } from '@/components/StatusCard';
import { Body, Button, Screen, TextButton, Title } from '@/components/ui';
import { exitFlow } from '@/flow/exitFlow';
import { createDidAfterSettle, didFailure } from '@/flow/steps';
import { getFlow, setFlow, useFlowStore } from '@/flow/useFlowStore';
import { didStoreForWallet } from '@/platform/didStore';
import { withWalletJob, shouldCheckDidHistory } from '@/platform/wallet';

type Created = Awaited<ReturnType<typeof createDid>>;
let creating: { read: ReturnType<typeof getFlow>['read']; result: Promise<Created> } | null = null;

/**
 * One createDid at a time, however often the screen mounts. A pending sponsorship
 * is internalized first (best effort: it pays the fee, but must not block).
 */
async function createOnce(): Promise<Created> {
  const read = getFlow().read;
  if (creating) {
    if (creating.read !== read) throw new Error('A previous identity check is still finishing.');
    return creating.result;
  }
  const result = withWalletJob(async wallet => {
    const store = await didStoreForWallet(wallet);
    return createDidAfterSettle(wallet, w => createDid(w, store));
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
    if (f.read === null || f.sponsored === null || f.did !== null) return;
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

  if (read === null || sponsored === null) {
    return (
      <Screen>
        <Title>Your DID</Title>
        <Body>This step needs a verified passport read.</Body>
        <TextButton label="Back to home" onPress={exitFlow} />
      </Screen>
    );
  }

  if (checkHistory) {
    return (
      <Screen>
        <Title>Have you had a digital ID before?</Title>
        <Body>We can’t confirm this wallet’s history. There’s no digital ID record on this phone. Creating another ID won’t bring an existing one back.</Body>
        <Body tone="muted">If you had an ID or aren’t sure, stop here. Check your old phone or contact your issuer before continuing.</Body>
        <Button label="Back to home" onPress={exitFlow} />
        <TextButton label="This is my first digital ID" onPress={() => { setCheckHistory(false); setFirstId(true); }} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <Title>Your DID</Title>
      {did === null && error === null && (
        <StatusCard status="working" title="Creating your DID" text="Your wallet is submitting your DID. This can take a minute." />
      )}
      {error !== null && (
        <>
          <StatusCard status="fail" title="Digital ID setup paused" text={error.title} />
          {error.retry && (
            <Button
              label="Try again"
              onPress={() => {
                setError(null);
                setAttempt(a => a + 1);
              }}
            />
          )}
        </>
      )}
      {did !== null && (
        <>
          <StatusCard status="pass" title="DID submitted" text="Network confirmation may still be pending. Next, the verification service checks your passport certificate request." />
          <DidDetails did={did.did} issuanceTxid={did.issuanceTxid} documentTxid={did.documentTxid} />
          <Button label="Get my passport certificate" onPress={() => router.push('/flow/certificate')} />
        </>
      )}
      <TextButton label="Cancel" onPress={exitFlow} />
    </Screen>
  );
}
