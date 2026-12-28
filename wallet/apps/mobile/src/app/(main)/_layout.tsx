import { Redirect, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { OfflineBar } from '@/components/OfflineBar';
import { PrivacyCover } from '@/components/PrivacyCover';
import { LifeBuoy } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { resumeRecovery, walletPresent } from '@/platform/wallet';

// Every post-onboarding route lives in this group: reachable once this phone has a wallet. The
// recovery phrase need not be backed up yet; scanning a passport asks for it first
// (src/backup/requireBackup.ts), so people can look around before the hard part.
export default function MainLayout() {
  const [present, setPresent] = useState<boolean | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    resumeRecovery().then(walletPresent).then(
      (v) => live && setPresent(v),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  if (failed) return (
    <OnboardingStep icon={LifeBuoy} title="Check interrupted setup" back={false}
      body="We couldn’t verify the wallet on this phone. Unlock your device and try again. Keep Assert installed. If you have your 24 words, you can also restore them on another trusted phone."
      primary={{ label: 'Check saved wallet', onPress: () => { setFailed(false); setAttempt(n => n + 1); } }} />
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
