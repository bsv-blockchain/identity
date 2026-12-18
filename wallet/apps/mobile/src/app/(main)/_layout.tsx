import { Redirect, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { OfflineBar } from '@/components/OfflineBar';
import { PrivacyCover } from '@/components/PrivacyCover';
import { walletPresent } from '@/platform/wallet';

// Every post-onboarding route lives in this group: reachable once this phone has a wallet. The
// recovery phrase need not be backed up yet; scanning a passport asks for it first
// (src/backup/requireBackup.ts), so people can look around before the hard part.
export default function MainLayout() {
  const [present, setPresent] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    walletPresent().then(
      (v) => live && setPresent(v),
      () => live && setPresent(false),
    );
    return () => {
      live = false;
    };
  }, []);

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
