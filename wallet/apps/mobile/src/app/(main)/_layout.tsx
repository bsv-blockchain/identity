import { Redirect, Stack, router, useSegments } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Modal, StatusBar, Text, useColorScheme, View } from 'react-native';
import { OfflineBar } from '@/components/OfflineBar';
import { PrivacyCover } from '@/components/PrivacyCover';
import { Illustration } from '@/components/welcome/slides';
import { Trash2 } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { TextButton } from '@/components/ui';
import { ReviewSetupScreen, SetupPausedScreen, UnlockScreen } from '@/components/WalletAccess';
import { RecoveryPending } from '@/platform/recoveryJournal';
import { unlockMessage } from '@/onboarding/restore';
import {
  canCancelSetup, cancelSetup, deleteWalletFromDevice, deletionPending, subscribeLock,
  restoreReference, resumeRecovery, sessionLocked, unlockSession, walletPresent,
} from '@/platform/wallet';

// Every post-onboarding route lives in this group: reachable once this phone has a wallet. The
// document flow separately requires a confirmed backup before a passport scan.
export default function MainLayout() {
  const dark = useColorScheme() === 'dark';
  const segments = useSegments();
  const locked = useSyncExternalStore(subscribeLock, sessionLocked, sessionLocked);
  const [mounted, setMounted] = useState(false);
  const [message, setMessage] = useState<string>();
  const [unlockPaused, setUnlockPaused] = useState(false);
  const [canRepair, setCanRepair] = useState(false);
  const [canCancel, setCanCancel] = useState(false);
  const [present, setPresent] = useState<boolean | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    resumeRecovery().then(walletPresent).then(
      (v) => {
        if (live) {
          setPresent(v);
          setMounted(v && !sessionLocked());
        }
      },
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

  async function finishDeletion() {
    if (busy) return;
    setBusy(true);
    setDeleteFailed(false);
    try {
      // Only resume the deletion we already know about. Never initiate a new one here.
      if (await deletionPending()) await deleteWalletFromDevice();
      setConfirm(false);
      setDeleting(false);
      retry();
    } catch {
      setDeleteFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (failed && deleting) return (
    <OnboardingStep icon={Trash2} back={false} art={<Illustration scene="paused" compact />}
      title={confirm ? 'Finish deleting this wallet?' : 'Deletion paused'}
      body={confirm
        ? 'This erases the remaining wallet keys and records from this phone. You’ll need your 24 words for the key and a saved file for your ID and cards.'
        : 'You asked to delete this wallet. Some data may still be on this phone. Review what will be removed before continuing.'}
      inlineActions={confirm}
      primary={confirm
        ? { label: 'Delete remaining data', variant: 'destructive', busy, onPress: () => void finishDeletion() }
        : { label: 'Review deletion', onPress: () => setConfirm(true) }}
      secondary={confirm ? { label: 'Back to review', disabled: busy, onPress: () => setConfirm(false) } : undefined}>
      {deleteFailed && <Text accessibilityRole="alert" className="text-center text-body text-destructive">
        Couldn’t finish deleting. Keep Assert installed and try again.
      </Text>}
    </OnboardingStep>
  );
  function retry() {
    setConfirm(false);
    setFailed(false);
    setMessage(undefined);
    setAttempt(n => n + 1);
  }
  if (failed && canCancel && confirm) return (
    <ReviewSetupScreen
      busy={busy}
      message={message}
      onKeep={() => { setConfirm(false); setMessage(undefined); }}
      onDiscard={() => {
        setBusy(true);
        void cancelSetup().then(retry, e => setMessage(unlockMessage(e))).finally(() => setBusy(false));
      }}
    />
  );
  const help = () => router.push('/(onboarding)/unlock-help');
  if (failed || (present === null && attempt > 0 && !deleting)) {
    const review = { label: 'Review setup', onPress: () => setConfirm(true) };
    return (
      <SetupPausedScreen
        busy={!failed || busy}
        onCheck={retry}
        secondary={canRepair ? { label: 'Repair with my 24 words', onPress: () => router.push('/(onboarding)/restore') }
          : canCancel ? review : { label: 'Recovery options', onPress: help }}
      >
        {failed && canRepair && canCancel && <TextButton {...review} disabled={busy} />}
      </SetupPausedScreen>
    );
  }
  if (present === null) return null;
  if (!present) return <Redirect href="/(onboarding)/welcome" />;
  function unlock() {
    setBusy(true);
    void unlockSession().then(() => {
      setMounted(true);
      setUnlockPaused(false);
      setMessage(undefined);
    }, e => {
      setUnlockPaused(e instanceof RecoveryPending);
      setMessage(unlockMessage(e));
    }).finally(() => setBusy(false));
  }
  // Keep the stack mounted. Remounting issuance screens could repeat an
  // in-flight request after the system authentication prompt.
  return (
    <View style={{ flex: 1 }}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      {(mounted || !locked) && <Stack screenOptions={{ headerShown: false }}>
        {/* The backup is its own short flow, presented over whatever asked for it. */}
        <Stack.Screen name="backup" options={{ presentation: 'modal', gestureEnabled: false }} />
      </Stack>}
      <OfflineBar />
      <PrivacyCover />
      <Modal visible={locked && segments[0] === '(main)'} onRequestClose={() => {}}>
        {unlockPaused
          ? <SetupPausedScreen retryOnly busy={busy} onCheck={unlock} secondary={{ label: 'Recovery options', onPress: help }} />
          : <UnlockScreen busy={busy} message={message} onUnlock={unlock} onHelp={help} />}
      </Modal>
    </View>
  );
}
