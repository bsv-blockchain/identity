import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { haptic } from '@/platform/haptics';
import { InfoButton } from '../InfoButton';
import { Page } from '../Page';
import { BackButton, Button, TextButton } from '../ui';
import { WIDE_COLUMN_MAX, useShortAndWide } from '../layout';
import { AssertLogo } from './AssertLogo';
import { SLIDES } from './content';
import { EASE_OUT, enter, usePalette, useStill } from './motion';
import { Illustration } from './slides';

export function WelcomeFlow({ onFinish, onRestore }: { onFinish: () => void; onRestore?: () => void }) {
  const [slide, setSlide] = useState(0);
  const { key, title, body, info } = SLIDES[slide]!;
  const last = slide === SLIDES.length - 1;
  const still = useStill();
  const wide = useShortAndWide();
  const palette = usePalette();
  const previous = useCallback(() => setSlide(i => Math.max(0, i - 1)), []);
  useFocusEffect(useCallback(() => {
    if (!slide) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { previous(); return true; });
    return () => sub.remove();
  }, [slide, previous]));

  return (
    <Page
      max={WIDE_COLUMN_MAX}
      className="px-6 pb-4 pt-4"
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingVertical: 16 }}
      header={
        <View className="min-h-[44px] flex-row items-center justify-between">
          {slide === 0 ? <AssertLogo /> : <BackButton onPress={previous} />}
          {onRestore && !last && (
            <Pressable accessibilityRole="button" onPress={onRestore} className="min-h-[44px] shrink justify-center rounded-full px-2 active:bg-secondary">
              <Text className="text-center text-callout font-semibold text-bolt">Restore or help</Text>
            </Pressable>
          )}
        </View>
      }
      footer={
        <View className="w-full max-w-[420px] gap-1 self-center">
          <View className="flex-row justify-center">
            {SLIDES.map((s, i) => (
              <Pressable
                key={s.key}
                accessibilityRole="button"
                accessibilityLabel={`Screen ${i + 1} of ${SLIDES.length}, ${s.title}`}
                accessibilityState={{ selected: i === slide }}
                onPress={() => { void haptic.select(); setSlide(i); }}
                className="h-[44px] w-[44px] items-center justify-center"
              >
                <Animated.View style={{
                  height: 5, borderRadius: 999, width: 36,
                  backgroundColor: i === slide ? palette.bolt : palette.border,
                  transitionProperty: still ? 'none' : 'backgroundColor',
                  transitionDuration: 240, transitionTimingFunction: EASE_OUT,
                }} />
              </Pressable>
            ))}
          </View>
          <Button size="lg" label={last ? (onRestore ? 'Create my wallet' : 'Done') : 'Continue'}
            onPress={last ? onFinish : () => setSlide(slide + 1)} />
          {last && onRestore
            ? <TextButton tone="quiet" label="Restore my wallet" onPress={onRestore} />
            : last ? <View className="h-11" />
              : <TextButton tone="quiet" label={onRestore ? 'Skip to wallet setup' : 'Close introduction'} onPress={onFinish} />}
        </View>
      }
    >
      <View style={wide ? { flexDirection: 'row', alignItems: 'center', gap: 32 } : { alignItems: 'center', gap: 26 }}>
        <View style={wide ? { flex: 1 } : { width: '100%' }}>
          <Illustration key={key} scene={key} />
        </View>
        <View key={key + '-copy'} accessibilityLiveRegion="polite" style={wide ? { flex: 1.15, alignItems: 'flex-start' } : { width: '100%', maxWidth: 350, alignItems: 'center' }}>
          <Animated.View style={enter(still, 70)}>
            <Text accessibilityRole="header" textBreakStrategy="balanced" className={wide ? 'font-heading text-display text-foreground' : 'text-center font-heading text-display text-foreground'}>
              {title}
            </Text>
          </Animated.View>
          <Animated.View style={enter(still, 115)}>
            <Text textBreakStrategy="balanced" className={wide ? 'mt-3 text-headline text-muted-foreground' : 'mt-3 text-center text-headline text-muted-foreground'}>
              {body}
            </Text>
          </Animated.View>
          <Animated.View style={[{ marginTop: 6 }, enter(still, 160)]}>
            <InfoButton {...info} showTitle />
          </Animated.View>
        </View>
      </View>
    </Page>
  );
}
