import { Redirect, Stack } from 'expo-router';
import { View } from 'react-native';
import { PrivacyCover } from '@/components/PrivacyCover';
import { useBackupGate } from '@/platform/backupGate';

// Every post-onboarding route lives in this group, so none is reachable until
// the recovery phrase has been confirmed.
export default function MainLayout() {
  const confirmed = useBackupGate();

  if (confirmed === null) return null;
  if (!confirmed) return <Redirect href="/(onboarding)/welcome" />;
  // The cover sits over the Stack here rather than in a flow/_layout, which would nest a
  // second navigator and change how the flow screens' back gestures behave.
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false }} />
      <PrivacyCover />
    </View>
  );
}
