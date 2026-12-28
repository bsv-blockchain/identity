import { Redirect, Stack, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { OfflineBar } from '@/components/OfflineBar';
import { PrivacyCover } from '@/components/PrivacyCover';
import { LifeBuoy } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { deleteWalletFromDevice, deletionPending, resumeRecovery, walletPresent } from '@/platform/wallet';

// Every post-onboarding route lives in this group: reachable once this phone has a wallet. The
// recovery phrase need not be backed up yet; scanning a passport asks for it first
// (src/backup/requireBackup.ts), so people can look around before the hard part.
export default function MainLayout() {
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
        if (live) {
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
  if (failed) return (
    <OnboardingStep icon={LifeBuoy} title="Check interrupted setup" back={false}
      body="We couldn’t verify the wallet on this phone. Unlock your device and try again. Keep Assert installed. If you have your 24 words, you can also restore them on another trusted phone."
      primary={{ label: 'Check saved wallet', onPress: () => { setFailed(false); setAttempt(n => n + 1); } }}
      secondary={{ label: 'Repair with matching words', onPress: () => router.push('/(onboarding)/restore') }} />
  );
  if (present === null) return null;
  if (!present) return <Redirect href="/(onboarding)/welcome" />;
  // The cover sits over the Stack here rather than in a flow/_layout, which would nest a
  // second navigator and change how the flow screens' back gestures behave.
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false }}>
        {/* The backup is its own short flow, presented over whatever asked for it. */}
        <Stack.Screen name="backup" options={{ presentation: 'modal', gestureEnabled: false }} />
      </Stack>
      <OfflineBar />
      <PrivacyCover />
    </View>
  );
}
