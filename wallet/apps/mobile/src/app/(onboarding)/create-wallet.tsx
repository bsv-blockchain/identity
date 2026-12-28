import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { KeyRound } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { StatusCard } from '@/components/StatusCard';
import { Spinner, TextButton } from '@/components/ui';
import { DEGRADED_COPY, unlockMessage } from '@/onboarding/restore';
import { haptic } from '@/platform/haptics';
import { ConsentRequired } from '@/platform/keyVault';
import { capability } from '../../../modules/assert-keystore';
import { loadOrCreateWallet } from '@/platform/wallet';

/**
 * After the introduction ("Create my wallet" or "Skip to wallet setup"): the wallet is made here, on this
 * phone, and home opens. The recovery phrase is not shown now; home's "Finish setting up" and
 * Settings ask for it, and scanning a passport waits for it (src/backup). The phone's own check
 * protects the new key, so its prompt may show while this runs.
 *
 * It starts by itself, except on a phone whose key can only be protected by the screen lock
 * (degraded): that is said first, and the user continues.
 */
export default function CreateWallet() {
  const [state, setState] = useState<'checking' | 'degraded' | 'creating' | 'failed'>('checking');
  const [error, setError] = useState<string | null>(null);

  const start = useCallback(async (allowDegraded = false) => {
    setState('creating');
    setError(null);
    try {
      await loadOrCreateWallet(allowDegraded);
      void haptic.success();
      if (router.canDismiss()) router.dismissAll();
      router.replace('/');
    } catch (e) {
      if (e instanceof ConsentRequired) {
        setState('degraded');
        return;
      }
      setError(unlockMessage(e));
      setState('failed');
      void haptic.error();
    }
  }, []);

  useEffect(() => {
    capability().then(
      (l) => (l === 'degraded' ? setState('degraded') : void start()),
      () => {
        setError('Device check unavailable. Unlock your phone and try again later.');
        setState('failed');
      },
    );
  }, [start]);

  const restore = { label: 'I already have a wallet', onPress: () => router.push('/(onboarding)/recover') };

  if (state === 'checking' || state === 'creating') {
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-background px-8" accessibilityLiveRegion="polite">
        <Spinner />
        <Text textBreakStrategy="balanced" className="text-center font-heading text-title text-foreground">Setting up your wallet</Text>
        <Text textBreakStrategy="balanced" className="text-center text-body text-muted-foreground">Its keys are made here, on this phone.</Text>
      </View>
    );
  }

  return (
    <OnboardingStep
      icon={KeyRound}
      title="Create your wallet"
      body="Assert keeps a private wallet on this phone. It holds the keys for your digital identity."
      primary={{ label: state === 'failed' ? 'Try again' : 'Continue', onPress: () => void start(state === 'degraded') }}
      secondary={{ ...restore, tone: 'quiet' }}
    >
      {state === 'degraded' && <StatusCard status="warning" title="Protected by your screen lock only" text={DEGRADED_COPY} />}
      {error !== null && <TextButton label="Review setup options" onPress={() => router.replace('/')} />}
      {error !== null && <StatusCard status="fail" title="Couldn’t finish setup" text={error} />}
    </OnboardingStep>
  );
}
