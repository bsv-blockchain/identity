import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Screen, Title } from '@/components/ui';
import { loadOrCreateWallet } from '@/platform/wallet';

export default function CreateWallet() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      await loadOrCreateWallet();
      router.replace('/(onboarding)/backup');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not set up your wallet.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen back>
      <View className="gap-2">
        <Title>Create your wallet</Title>
        <Body tone="muted">Assert keeps a private wallet on this phone. It holds the keys for your digital identity.</Body>
      </View>
      <Body>Next you will write down a 24-word recovery phrase. Keep it somewhere safe and offline.</Body>
      {error !== null && <Body tone="error">{error}</Body>}
      <Button label="Create my wallet" onPress={start} busy={busy} />
    </Screen>
  );
}
