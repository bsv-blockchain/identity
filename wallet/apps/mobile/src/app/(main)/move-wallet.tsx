import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Smartphone, ShieldCheck } from '@/components/icons';
import { RecoveryArt } from '@/recovery/RecoveryArt';
import { backupInfo } from '@/recovery/topics';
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
      art={!code && <RecoveryArt scene="phones" />}
      info={backupInfo}
      body="First check your 24 words. Then save your ID and cards in a separate file. This phone will still work."
      secondary={backedUp ? { label: 'Show my 24 words', onPress: () => router.push('/recovery-phrase') } : undefined}
      primary={{
        label: backedUp ? 'Check my backup' : 'Save my 24 words',
        disabled: backedUp === null,
        onPress: () => router.push(backedUp ? '/check-backup' : '/backup'),
      }}
    >
      <Button variant="secondary" label="Save identity file" onPress={() => router.push('/identity-file')} />
      <Tip
        icon={Smartphone}
        title="Open Assert on the new phone"
        body="Tap Restore or help. Pick My identity file and 24 words, or My 24 words."
      />
      <Tip
        icon={ShieldCheck}
        title="Compare both phones"
        info={{ title: 'What does the code do?', body: 'The code checks if the two phones show the same wallet. It lasts two minutes. It can’t move or unlock your wallet.' }}
        body="Tap Scan old phone on the new phone. Keep this phone until you’ve checked the new one."
      />
      {code && <View className="gap-3">
        <QR value={code.value} label="Temporary wallet comparison code" />
        <Body tone="muted">No camera? Compare every group below on both phones.</Body>
        <Text className="text-callout text-foreground">{code.identity.match(/.{1,6}/g)?.join(' ')}</Text>
      </View>}
      {error && <Body tone="error">{error}</Body>}
      <Button variant="secondary" busy={busy} label={code ? 'Hide code' : 'Show comparison code'}
        onPress={() => code ? setCode(undefined) : void showCode()} />
    </RecoveryPage>
  );
}
