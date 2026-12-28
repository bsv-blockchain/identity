import { Redirect, Stack, router, useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Modal, View } from 'react-native';
import { OfflineBar } from '@/components/OfflineBar';
import { PrivacyCover } from '@/components/PrivacyCover';
import { LifeBuoy } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { TextButton } from '@/components/ui';
import { unlockMessage } from '@/onboarding/restore';
import {
  canCancelSetup, cancelSetup, deleteWalletFromDevice, deletionPending, lockSession,
  restoreReference, resumeRecovery, sessionLocked, unlockSession, walletPresent,
} from '@/platform/wallet';

// Every post-onboarding route lives in this group: reachable once this phone has a wallet. The
// document flow separately requires a confirmed backup before a passport scan.
export default function MainLayout() {
  const segments = useSegments();
  const [locked, setLocked] = useState(sessionLocked);
  const [message, setMessage] = useState<string>();
  const [canRepair, setCanRepair] = useState(false);
  const [canCancel, setCanCancel] = useState(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background') setLocked(lockSession());
    });
    return () => sub.remove();
  }, []);
  const [present, setPresent] = useState<boolean | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    resumeRecovery().then(walletPresent).then(
      (v) => live && setPresent(v),
      async () => {
        const pending = await deletionPending().catch(() => false);
        const discard = !pending && await canCancelSetup().catch(() => false);
        const repair = !pending && await restoreReference().then(r => !!r.repair, () => false);
        if (live) {
          setCanRepair(repair);
          setCanCancel(discard);
          setDeleting(pending);
          setFailed(true);
        }
      },
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  if (failed && deleting) return (
    <OnboardingStep icon={LifeBuoy} back={false} title={confirm ? 'Finish deleting this wallet?' : 'Deletion is incomplete'}
      body="This phone may still hold wallet data. Finishing removes the remaining local keys and records. You’ll need your saved words to restore the key."
      primary={{ label: 'Retry saved operation', disabled: busy, onPress: () => {
        setConfirm(false);
        setFailed(false);
        setAttempt(n => n + 1);
      } }}
      secondary={{ label: confirm ? 'Delete remaining data' : 'Review deletion', tone: 'destructive', disabled: busy,
        onPress: () => {
          if (!confirm) return setConfirm(true);
          setBusy(true);
          void deleteWalletFromDevice().then(() => setPresent(false), () => setConfirm(false))
            .then(() => deletionPending()).then(setFailed, () => setFailed(true)).finally(() => setBusy(false));
        } }} />
  );
  function retry() {
    setConfirm(false);
    setFailed(false);
    setMessage(undefined);
    setAttempt(n => n + 1);
  }
  if (failed && canCancel && confirm) return (
    <OnboardingStep icon={LifeBuoy} title="Discard unfinished setup?" back={false}
      body={message ?? 'This removes the unfinished setup key from this phone. Any previous wallet and local records stay here. Keep your written backup.'}
      primary={{ label: 'Keep setup', disabled: busy, onPress: () => { setConfirm(false); setMessage(undefined); } }}
      secondary={{ label: 'Discard unfinished setup', tone: 'destructive', disabled: busy, onPress: () => {
        setBusy(true);
        void cancelSetup().then(retry, e => setMessage(unlockMessage(e))).finally(() => setBusy(false));
      } }} />
  );
  if (failed) return (
    <OnboardingStep icon={LifeBuoy} title="Check interrupted setup" back={false}
      body="We couldn’t verify the wallet on this phone. Unlock your device and try again. Keep Assert installed. If you have your 24 words, you can also restore them on another trusted phone."
      primary={{ label: 'Check saved wallet', onPress: retry }}
      secondary={canRepair ? { label: 'Repair with matching words', onPress: () => router.push('/(onboarding)/restore') } : undefined}>
      {canCancel && <TextButton label="Review unfinished setup" onPress={() => setConfirm(true)} />}
    </OnboardingStep>
  );
  if (present === null) return null;
  if (!present) return <Redirect href="/(onboarding)/welcome" />;
  // Keep the stack mounted. Remounting issuance screens could repeat an
  // in-flight request after the system authentication prompt.
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false }}>
        {/* The backup is its own short flow, presented over whatever asked for it. */}
        <Stack.Screen name="backup" options={{ presentation: 'modal', gestureEnabled: false }} />
      </Stack>
      <OfflineBar />
      <PrivacyCover />
      <Modal visible={locked && sessionLocked() && segments[0] === '(main)'} onRequestClose={() => {}}>
        <OnboardingStep icon={LifeBuoy} back={false} title="Unlock your wallet"
          body={message ?? 'Verify it’s you to return to your wallet.'}
          primary={{ label: 'Unlock', busy, onPress: () => {
            setBusy(true);
            void unlockSession().then(() => { setLocked(sessionLocked()); setMessage(undefined); },
              e => setMessage(unlockMessage(e))).finally(() => setBusy(false));
          } }}
          secondary={{ label: 'I can’t unlock my wallet', disabled: busy,
            onPress: () => router.push('/(onboarding)/unlock-help') }} />
      </Modal>
    </View>
  );
}
