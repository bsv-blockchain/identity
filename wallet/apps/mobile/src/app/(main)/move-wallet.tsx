import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Smartphone, ShieldCheck } from '@/components/icons';
import { RecoveryPage, Tip } from '@/recovery/RecoveryUI';
import { useBackedUp } from '@/platform/backupGate';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { Body, Button } from '@/components/ui';
import { chain } from '@/config';
import { unlockMessage } from '@/onboarding/restore';
import { backupReference } from '@/platform/wallet';
import { comparisonCode, COMPARISON_MS } from '@/recovery/comparison';
import { QR } from '@/recovery/PracticeVisuals';

export default function MoveWallet() {
  const backedUp = useBackedUp();
  const [code, setCode] = useState<{ value: string; identity: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const session = usePrivateScreen(() => setCode(undefined));
  useEffect(() => {
    if (!code) return;
    const timeout = setTimeout(() => setCode(undefined), COMPARISON_MS);
    return () => clearTimeout(timeout);
  }, [code]);

  async function showCode() {
    const active = session();
    setBusy(true);
    setError(undefined);
    try {
      const identity = await backupReference();
      if (active()) setCode({ identity, value: comparisonCode(identity, chain()) });
    } catch (e) {
      if (active()) setError(unlockMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <RecoveryPage
      title="Move to a new phone"
      body="Save an identity file for your ID and certificates. Keep your 24 words separate. The old phone will still work."
      secondary={{ label: 'Check my backup', onPress: () => router.push('/check-backup') }}
      primary={{
        label: backedUp ? 'Show my 24 words' : 'Save my 24 words',
        disabled: backedUp === null,
        onPress: () => router.push(backedUp ? '/recovery-phrase' : '/backup'),
      }}
    >
      <Button variant="secondary" label="Save identity records" onPress={() => router.push('/identity-file')} />
      <Tip
        icon={Smartphone}
        title="Open Assert on the new phone"
        body="Choose Restore or help → My identity file and 24 words. If you have only your words, choose My 24 words and compare the phones."
      />
      <Tip
        icon={ShieldCheck}
        title="Compare both phones"
        body="On your new phone, choose Scan old phone. This code compares the full identity for two minutes. It can’t move or unlock a wallet. Keep this phone until you’ve checked your new one."
      />
      {code && <View className="gap-3">
        <QR value={code.value} label="Temporary wallet comparison code" />
        <Body tone="muted">Without a camera, compare every group of the public key on both screens.</Body>
        <Text className="text-callout text-foreground">{code.identity.match(/.{1,6}/g)?.join(' ')}</Text>
      </View>}
      {error && <Body tone="error">{error}</Body>}
      <Button variant="secondary" busy={busy} label={code ? 'Hide code' : 'Show comparison code'}
        onPress={() => code ? setCode(undefined) : void showCode()} />
    </RecoveryPage>
  );
}
