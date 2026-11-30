import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, useTheme } from '@/components/ui';
import { clearFlow } from '@/flow/useFlowStore';
import { settlePendingQuietly, takeDroppedNotice } from '@/flow/sponsorPayment';
import { loadWallet } from '@/platform/wallet';

// Home route. The (main) layout has already checked the backup gate.
export default function Home() {
  const t = useTheme();
  const [identityKey, setIdentityKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState(false);

  // Back on home means the passport flow finished or was abandoned: drop its in-memory data.
  useFocusEffect(
    useCallback(() => {
      clearFlow();
      if (takeDroppedNotice()) setNotice(true);
    }, [])
  );

  useEffect(() => {
    loadWallet()
      .then(({ wallet }) => {
        // A sponsor payment left by a kill mid-flow: best effort here, the flow screens retry it too.
        settlePendingQuietly(wallet).then(() => {
          if (takeDroppedNotice()) setNotice(true);
        });
        return wallet.getPublicKey({ identityKey: true });
      })
      .then(({ publicKey }) => setIdentityKey(publicKey))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not open your wallet.'));
  }, []);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: t.neutral }}>
      <Text style={{ fontFamily: 'Chillax', fontSize: 28, color: t.onSurface }}>Assert</Text>
      {error !== null && <Text style={{ fontFamily: 'Chillax', color: t.error }}>{error}</Text>}
      {notice && (
        <Text style={{ fontFamily: 'Chillax', color: t.onSurfaceMuted }}>A sponsorship payment couldn&apos;t be added to this wallet.</Text>
      )}
      {/* Dev builds show the identity key on screen (never logged) for the relaunch check in docs/release-0.1-checklist.md. */}
      {__DEV__ && identityKey !== null && (
        <Text selectable style={{ fontFamily: 'Chillax', fontSize: 12, color: t.onSurfaceMuted }}>
          Identity key: {identityKey}
        </Text>
      )}
      {identityKey !== null && (
        <View style={{ alignSelf: 'stretch' }}>
          <Button label="Verify my passport" onPress={() => router.push('/flow/scan')} />
        </View>
      )}
    </View>
  );
}
