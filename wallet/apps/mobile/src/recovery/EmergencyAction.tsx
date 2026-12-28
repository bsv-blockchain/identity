import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { TextButton } from '@/components/ui';
import { walletPresent } from '@/platform/wallet';

// Don't open a wallet or show a device prompt to someone reading emergency help.
export function EmergencyAction({ fresh = false }: { fresh?: boolean }) {
  const [present, setPresent] = useState<boolean>();
  useFocusEffect(useCallback(() => {
    let live = true;
    void walletPresent().then(value => { if (live) setPresent(value); }, () => { if (live) setPresent(undefined); });
    return () => { live = false; };
  }, []));
  if (fresh && present === false) return <TextButton label="Start a separate wallet" onPress={() => router.push('/(onboarding)/start-over')} />;
  if (fresh || !present) return null;
  return <TextButton label="Check my cards in Recovery" onPress={() => router.dismissTo('/recovery-progress')} />;
}
