import { Redirect, Stack } from 'expo-router';
import { useBackupGate } from '@/platform/backupGate';

// Every post-onboarding route lives in this group, so none is reachable until
// the recovery phrase has been confirmed.
export default function MainLayout() {
  const confirmed = useBackupGate();
  if (confirmed === null) return null;
  if (!confirmed) return <Redirect href="/(onboarding)/welcome" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
