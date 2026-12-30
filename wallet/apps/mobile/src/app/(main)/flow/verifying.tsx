import { Stack, router, useFocusEffect } from 'expo-router';
import { setupStatus, verifyPassport } from 'identity-core';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { ShieldCheck, Timer } from '@/components/icons';
import { Illustration } from '@/components/welcome/slides';
import { OnboardingStep } from '@/components/OnboardingStep';
import { exitFlow } from '@/flow/exitFlow';
import { checkSetup, retryDelays, serviceAuth, type SetupResult } from '@/flow/setupCheck';
import { costInfo, delayInfo, setupCopy } from '@/flow/setupCopy';
import { getFlow, setFlow, useFlowStore } from '@/flow/useFlowStore';
import { didStoreForWallet } from '@/platform/didStore';
import { withWalletJob } from '@/platform/wallet';

type Read = NonNullable<ReturnType<typeof getFlow>['read']>;
type ScreenState = Exclude<SetupResult, { kind: 'covered' }>;
let running: { read: Read; result: Promise<SetupResult> } | undefined;

function runOnce(read: Read, requestId?: string, resend = false): Promise<SetupResult> {
  if (running) return running.read === read ? running.result : Promise.resolve({ kind: 'interrupted' });
  const result = withWalletJob<SetupResult>(async wallet => {
    const flow = getFlow();
    const service = flow.service;
    if (flow.read !== read || !service) return { kind: 'interrupted' };
    const auth = serviceAuth(wallet, service);
    return checkSetup(wallet, {
      issuerKey: service.identityKey,
      paymentKey: flow.paymentKey, resend: resend || !!requestId,
      onPayment: paymentKey => { if (getFlow().read === read) setFlow({ paymentKey }); },
      load: async () => (await didStoreForWallet(wallet)).load(),
      verify: () => {
        if (getFlow().read !== read || AppState.currentState !== 'active') throw new Error('Verification paused');
        return requestId ? setupStatus(auth, service.url, requestId) : verifyPassport(auth, service.url, read);
      },
    });
  }).catch((): SetupResult => ({ kind: 'interrupted' })).finally(() => { running = undefined; });
  running = { read, result };
  return result;
}

export default function Verifying() {
  const { read, service, paymentKey } = useFlowStore();
  const [failure, setFailure] = useState<ScreenState>();
  const [attempt, setAttempt] = useState<{ requestId?: string; resend?: boolean }>({});
  const [ticket, setTicket] = useState<string>();
  const [retries, setRetries] = useState(0);
  const last = useRef<{ read: Read; attempt: typeof attempt; result: Promise<SetupResult> } | null>(null);

  useFocusEffect(useCallback(() => {
    if (!read || !service) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Refocusing the screen can reattach to this request, never upload again.
    if (last.current?.read !== read || last.current.attempt !== attempt) {
      last.current = { read, attempt, result: runOnce(read, attempt.requestId, attempt.resend) };
    }
    void last.current.result.then(result => {
      if (!live || getFlow().read !== read) return;
      if (result.kind === 'covered') {
        setFlow({ sponsored: true, paymentKey: result.paymentKey });
        router.replace('/flow/did');
        return;
      }
      setTicket(result.kind === 'pending' ? result.requestId :
        result.kind === 'failed' || result.kind === 'interrupted' ? attempt.requestId : undefined);
      setFailure(result);
      if (result.kind !== 'pending' || !result.requestId) return;
      const delay = retryDelays[retries];
      if (!delay) return;
      timer = setTimeout(() => {
        if (!live || getFlow().read !== read || AppState.currentState !== 'active') return;
        setRetries(value => value + 1);
        setAttempt({ requestId: result.requestId });
      }, delay);
    });
    return () => { live = false; clearTimeout(timer); };
  }, [read, service, attempt, retries]));

  if (!read || !service) return (
    <OnboardingStep back={false} icon={ShieldCheck} title="Scan your passport first"
      body="Choose a verification service and check the details before you send them."
      primary={{ label: 'Back to Identity', onPress: exitFlow }} />
  );

  const canCheck = failure?.kind !== 'missing' && !!(ticket || paymentKey);
  const retry = () => {
    if (getFlow().read !== read) return;
    setFailure(undefined);
    setAttempt({ requestId: ticket, resend: !canCheck });
  };
  const existing = failure?.kind === 'existing' ? failure.did : null;
  const pending = failure?.kind === 'pending';
  const interrupted = failure?.kind === 'interrupted';
  const copy = failure?.kind === 'failed' ? { title: 'Passport check paused', body: failure.title }
    : pending && !ticket ? setupCopy.manual
    : pending && retries >= retryDelays.length ? setupCopy.delayed
    : setupCopy[failure?.kind ?? (canCheck ? 'rechecking' : 'checking')];
  const primary = !failure ? undefined
    : existing ? { label: 'Use my existing ID', onPress: () => {
      if (getFlow().read !== read) return;
      setFlow({ sponsored: false, did: existing });
      router.replace('/flow/certificate');
    } }
    : failure.kind === 'history' || failure.kind === 'unavailable' || (failure.kind === 'failed' && failure.retry === 'none')
      ? { label: 'Back to Identity', onPress: exitFlow }
    : failure.kind === 'failed' && failure.retry === 'chip'
      ? { label: 'Read the chip again', onPress: () => {
          router.replace('/flow/chip');
          setFlow({ read: null });
        } }
    : { label: canCheck ? 'Check again' : 'Send details again', onPress: retry };

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <OnboardingStep back={false} icon={pending ? Timer : ShieldCheck}
        art={<Illustration scene={pending ? 'waiting' : !failure ? 'check' : existing ? 'cards' : 'paused'} compact />}
        {...copy}
        info={pending && ticket ? delayInfo : costInfo}
        primary={primary}
        secondary={primary?.onPress === exitFlow ? undefined : {
          label: pending || interrupted ? 'Come back later' : 'Cancel', onPress: exitFlow,
        }}
      />
    </>
  );
}
