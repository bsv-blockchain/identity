import { Redirect, Stack } from 'expo-router';
import { useBackedUp } from '@/platform/backupGate';

// The scan button is only one entry point. Apply the same rule to every
// document route, including manual entry and a restored navigation stack.
export default function DocumentLayout() {
  const backedUp = useBackedUp();
  if (backedUp === null) return null;
  return backedUp ? <Stack screenOptions={{ headerShown: false }} /> : <Redirect href="/backup" />;
}
