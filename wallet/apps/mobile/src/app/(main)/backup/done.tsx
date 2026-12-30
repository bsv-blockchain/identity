import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { setAfterBackup, takeAfterBackup } from '@/backup/session';
import { RecoveryArt } from '@/recovery/RecoveryArt';
import { Page } from '@/components/Page';
import { Button, TextButton } from '@/components/ui';
import { enter, useStill } from '@/components/welcome/motion';

/** The backup is confirmed. If scanning asked for it, the button carries on with the scan. */
export default function Done() {
  // Read once: home takes it again after the modal closes and starts the scan.
  const [after] = useState(() => {
    const next = takeAfterBackup();
    setAfterBackup(next);
    return next;
  });
  const still = useStill();

  return (
    <Page
      className="gap-2 px-5 pb-6 pt-6"
      contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 24 }}
      footer={
        <View className="w-full gap-1 pt-3">
          <Button
            size="lg"
            label={after === 'scan' ? 'Scan a document' : 'Done'}
            onPress={() => router.dismissTo('/')}
          />
          {after !== 'scan' && <TextButton tone="quiet" label="Check all 24 words"
            onPress={() => router.dismissTo('/check-backup')} />}
        </View>
      }
    >
      <RecoveryArt scene="ready" />
      <View className="items-center gap-3">
        <Animated.View style={enter(still, 200)}>
          <Text accessibilityRole="header" textBreakStrategy="balanced" className="text-center font-heading text-display text-foreground">
            Three words checked
          </Text>
        </Animated.View>
        <Animated.View style={enter(still, 320)}>
          <Text textBreakStrategy="balanced" className="max-w-sm text-center text-body text-muted-foreground">
            Keep the paper away from your phone. You can check all 24 words in Settings → Recovery → Check my recovery options.
          </Text>
        </Animated.View>
      </View>
    </Page>
  );
}
