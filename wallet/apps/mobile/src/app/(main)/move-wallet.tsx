import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Smartphone, ShieldCheck } from '@/components/icons';
import { RecoveryPage, Tip } from '@/recovery/RecoveryUI';
import { useBackedUp } from '@/platform/backupGate';
import { loadWallet } from '@/platform/wallet';
import { maskKey } from '@/settings/content';

export default function MoveWallet() {
  const backedUp = useBackedUp();
  const [key, setKey] = useState<string>();
  useEffect(() => {
    loadWallet()
      .then(({ wallet }) => wallet.getPublicKey({ identityKey: true }))
      .then(
        ({ publicKey }) => setKey(maskKey(publicKey)),
        () => setKey('Unavailable')
      );
  }, []);
  return (
    <RecoveryPage
      title="Move to a new phone"
      body="Your recovery phrase brings your key to the new phone. It won’t move your certificates or disable this phone."
      secondary={{ label: 'Check my backup', onPress: () => router.push('/check-backup') }}
      primary={{
        label: backedUp ? 'Show my 24 words' : 'Save my 24 words',
        disabled: backedUp === null,
        onPress: () => router.push(backedUp ? '/recovery-phrase' : '/backup'),
      }}
    >
      <Tip
        icon={Smartphone}
        title="Open Assert on the new phone"
        body="Choose Restore or help → My 24 words. Enter your words there in private."
      />
      <Tip
        icon={ShieldCheck}
        title="Check the identity key"
        body="These first and last characters should match. Keep this phone until you have access to everything you need."
      />
      <View className="flex-row items-center justify-between rounded-2xl bg-card p-4">
        <Text className="text-callout text-muted-foreground">Identity key</Text>
        <Text selectable className="text-body font-semibold text-foreground">
          {key ?? '…'}
        </Text>
      </View>
    </RecoveryPage>
  );
}
