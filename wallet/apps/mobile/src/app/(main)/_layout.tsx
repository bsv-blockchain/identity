import { Redirect, Stack } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { PrivacyCover } from '@/components/PrivacyCover';
import { refreshMasterListInBackground } from '@/flow/masterList';
import { useBackupGate } from '@/platform/backupGate';

// Every post-onboarding route lives in this group, so none is reachable until
// the recovery phrase has been confirmed.
export default function MainLayout() {
  const confirmed = useBackupGate();
  // A newer signed CSCA master list, if a source is configured: once per launch, at most weekly.
  useEffect(() => {
    void refreshMasterListInBackground();
  }, []);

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
