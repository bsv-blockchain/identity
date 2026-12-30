import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';
import { InfoButton } from '@/components/InfoButton';
import { KeyRound } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { SettingUpWalletScreen, SetupPausedScreen, WalletAccessPage } from '@/components/WalletAccess';
import { RecoveryPending } from '@/platform/recoveryJournal';
import { StatusCard } from '@/components/StatusCard';
import { setupIssue, type SetupIssue } from '@/onboarding/create';
import { DEGRADED_COPY } from '@/onboarding/restore';
import { haptic } from '@/platform/haptics';
import { CheckUnavailable, ConsentRequired } from '@/platform/keyVault';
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
  const [state, setState] = useState<'checking' | 'degraded' | 'creating' | 'paused' | SetupIssue>('checking');

  const start = useCallback(async (allowDegraded = false) => {
    setState('creating');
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
      if (e instanceof RecoveryPending) {
        setState('paused');
        return;
      }
      setState(setupIssue(e, Platform.OS === 'ios'));
      void haptic.error();
    }
  }, []);

  useEffect(() => {
    capability().then(
      (l) => (l === 'degraded' ? setState('degraded') : void start()),
      () => setState(setupIssue(new CheckUnavailable(), Platform.OS === 'ios')),
    );
  }, [start]);

  const restore = { label: 'I already have a wallet', onPress: () => router.push('/(onboarding)/recover') };

  if (typeof state === 'object') return (
    <CreateWalletError issue={state} retry={() => void start()} onRestore={restore.onPress} />
  );

  // Re-enter the startup check instead of starting another wallet creation.
  if (state === 'paused') return (
    <SetupPausedScreen onCheck={() => router.replace('/')} secondary={restore} />
  );

  if (state === 'checking' || state === 'creating') return <SettingUpWalletScreen />;

  return (
    <OnboardingStep
      icon={KeyRound}
      title="Create your wallet"
      body="Assert keeps a private wallet on this phone. It holds the keys for your digital identity."
      primary={{ label: 'Continue', onPress: () => void start(state === 'degraded') }}
      secondary={{ ...restore, tone: 'quiet' }}
    >
      <StatusCard status="warning" title="Protected by your screen lock only" text={DEGRADED_COPY} />
    </OnboardingStep>
  );
}

function CreateWalletError({ issue, retry, onRestore }: {
  issue: SetupIssue;
  retry: () => void;
  onRestore: () => void;
}) {
  const [settings, setSettings] = useState<'initial' | 'opened' | 'unavailable'>('initial');
  const review = () => router.replace('/');
  const showSettings = issue.needsLock && Platform.OS === 'android' && settings === 'initial';
  const openSettings = () => {
    // Returning from Settings is not proof of a lock. Retry runs the regular device checks.
    void Linking.sendIntent('android.settings.SECURITY_SETTINGS').then(
      () => setSettings('opened'),
      () => setSettings('unavailable'),
    );
  };
  return (
    <WalletAccessPage
      scene="setup"
      onBack={() => router.canGoBack() ? router.back() : review()}
      title={settings === 'opened' ? 'Finish wallet setup' : issue.title}
      body={settings === 'unavailable' ? 'Open Settings and search for “Screen lock”. Set one up, then try again here.'
        : settings === 'opened' ? 'Once your screen lock is set, try again to finish setup.' : issue.body}
      primary={showSettings ? { label: 'Open settings', onPress: openSettings } : { label: 'Try again', onPress: retry }}
      secondary={{ label: 'Restore wallet', onPress: onRestore }}
    >
      <InfoButton {...issue.help} showTitle action={{ label: 'Review setup options', onPress: review }} />
    </WalletAccessPage>
  );
}
