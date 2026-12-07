import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Screen, TextButton, Title } from '@/components/ui';
import { DEGRADED_COPY, lostKeyReason } from '@/onboarding/restore';
import { capability } from '../../../modules/assert-keystore';
import { loadOrCreateWallet } from '@/platform/wallet';

export default function CreateWallet() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [degraded, setDegraded] = useState(false);

  useEffect(() => {
    capability().then((l) => setDegraded(l === 'degraded'), () => undefined);
  }, []);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      await loadOrCreateWallet();
      router.replace('/(onboarding)/backup');
    } catch (e) {
      // This phone had a wallet whose key can't be unlocked (on iOS, e.g. after the passcode was
      // turned off): restore it, or delete it, instead of an error that can only repeat.
      const reason = lostKeyReason(e);
      if (reason !== null) router.replace({ pathname: '/(onboarding)/restore', params: { reason } });
      else setError(e instanceof Error ? e.message : 'Could not set up your wallet.');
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
      {degraded && <Body tone="muted">{DEGRADED_COPY}</Body>}
      {error !== null && <Body tone="error">{error}</Body>}
      <Button label="Create my wallet" onPress={start} busy={busy} />
      <TextButton label="I already have a wallet" onPress={() => router.push('/(onboarding)/restore')} disabled={busy} />
    </Screen>
  );
}
