import { router } from 'expo-router';
import { useState } from 'react';
import { Body, Button, Screen, Title, useTheme } from '@/components/ui';
import { loadOrCreateWallet } from '@/platform/wallet';

export default function CreateWallet() {
  const t = useTheme();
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
    <Screen>
      <Title>Create your wallet</Title>
      <Body>Assert keeps a private wallet on this phone. It holds the keys for your digital identity.</Body>
      <Body>Next you will write down a 24-word recovery phrase. Keep it somewhere safe and offline.</Body>
      {error !== null && <Body color={t.error}>{error}</Body>}
      <Button label={busy ? 'Setting up…' : 'Create my wallet'} onPress={start} disabled={busy} />
    </Screen>
  );
}
