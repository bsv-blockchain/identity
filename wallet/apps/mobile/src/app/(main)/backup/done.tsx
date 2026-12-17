import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { css } from 'react-native-reanimated';
import { setAfterBackup, takeAfterBackup } from '@/backup/session';
import { Check } from '@/components/icons';
import { Page } from '@/components/Page';
import { Button } from '@/components/ui';
import { EASE_OUT, enter, useStill } from '@/components/welcome/motion';

const POP = css.keyframes({
  '0%': { opacity: 0, transform: [{ scale: 0.6 }] },
  '60%': { opacity: 1, transform: [{ scale: 1.08 }] },
  '100%': { opacity: 1, transform: [{ scale: 1 }] },
});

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
          <View className="h-11" />
        </View>
      }
    >
      <Animated.View
        style={still ? undefined : { animationName: POP, animationDuration: 520, animationTimingFunction: EASE_OUT, animationFillMode: 'both' }}
      >
        <View className="size-24 items-center justify-center rounded-full bg-positive">
          <Check className="text-positive-foreground" size={44} strokeWidth={3} />
        </View>
      </Animated.View>
      <View className="items-center gap-3">
        <Animated.View style={enter(still, 200)}>
          <Text accessibilityRole="header" textBreakStrategy="balanced" className="text-center font-heading text-[28px] leading-tight text-foreground">
            Your phrase is saved
          </Text>
        </Animated.View>
        <Animated.View style={enter(still, 320)}>
          <Text textBreakStrategy="balanced" className="max-w-sm text-center text-[15px] leading-relaxed text-muted-foreground">
            Keep the paper somewhere safe and offline. You can see the words again in Settings.
          </Text>
        </Animated.View>
      </View>
    </Page>
  );
}
