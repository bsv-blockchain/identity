import { Redirect, Stack, useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useTheme } from '@/components/ui';
import { shouldCover } from '@/flow/privacyCover';
import { useBackupGate } from '@/platform/backupGate';

// Every post-onboarding route lives in this group, so none is reachable until
// the recovery phrase has been confirmed.
export default function MainLayout() {
  const t = useTheme();
  const confirmed = useBackupGate();
  const segments = useSegments();
  const [appState, setAppState] = useState(AppState.currentState);

  useEffect(() => {
    const sub = AppState.addEventListener('change', setAppState);
    return () => sub.remove();
  }, []);

  if (confirmed === null) return null;
  if (!confirmed) return <Redirect href="/(onboarding)/welcome" />;
  // The cover sits over the Stack here rather than in a flow/_layout, which would nest a
  // second navigator and change how the flow screens' back gestures behave.
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false }} />
      {shouldCover(appState, segments) && <View style={[StyleSheet.absoluteFill, { backgroundColor: t.neutral }]} />}
    </View>
  );
}
