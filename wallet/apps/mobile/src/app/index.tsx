import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '@/components/ui';
import { useBackupGate } from '@/platform/backupGate';
import { loadOrCreateWallet } from '@/platform/wallet';

// Home route. Unconfirmed users go to onboarding; Tasks 10-11 add the DID and passport screens.
export default function Home() {
  const confirmed = useBackupGate();
  if (confirmed === null) return null;
  if (!confirmed) return <Redirect href="/(onboarding)/welcome" />;
  return <Wallet />;
}

function Wallet() {
  const t = useTheme();
  const [identityKey, setIdentityKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadOrCreateWallet()
      .then(({ wallet }) => wallet.getPublicKey({ identityKey: true }))
      .then(({ publicKey }) => setIdentityKey(publicKey))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not open your wallet.'));
  }, []);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: t.neutral }}>
      <Text style={{ fontFamily: 'Chillax', fontSize: 28, color: t.onSurface }}>Assert</Text>
      {error !== null && <Text style={{ fontFamily: 'Chillax', color: t.error }}>{error}</Text>}
      {/* Dev builds show the identity key on screen (never logged) for the relaunch check in docs/release-0.1-checklist.md. */}
      {__DEV__ && identityKey !== null && (
        <Text selectable style={{ fontFamily: 'Chillax', fontSize: 12, color: t.onSurfaceMuted }}>
          Identity key: {identityKey}
        </Text>
      )}
    </View>
  );
}
