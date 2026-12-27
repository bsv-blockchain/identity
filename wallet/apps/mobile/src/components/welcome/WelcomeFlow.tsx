import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Page } from '../Page';
import { AssertLogo } from './AssertLogo';
import { SLIDES, type SlideKey } from './content';
import { ChevronLeft } from './icons';
import { haptic } from '@/platform/haptics';
import { WIDE_COLUMN_MAX, useShortAndWide } from '../layout';
import { EASE_OUT, enter, usePalette, useStill } from './motion';
import { ActCheck, ActIntro, ActRead, ActVerified } from './slides';

const ART: Record<SlideKey, () => React.JSX.Element> = { intro: ActIntro, read: ActRead, check: ActCheck, verified: ActVerified };

/**
 * The first run, ported from prototype/components/welcome/welcome-flow.tsx: four screens,
 * the logo on the first and a back arrow after it, progress dots, one primary button and
 * "Skip for now" under it. Both "Get started" and Skip call `onFinish`, which creates the
 * wallet and opens home; the recovery phrase is asked for later (src/backup). On first run the
 * last screen's second action is "Restore it" (`onRestore`) instead of Skip. The prototype's
 * handle step is left out: 0.1 has no handles.
 */
export function WelcomeFlow({ onFinish, onRestore }: { onFinish: () => void; /** First run only: the last screen offers restoring instead of skipping. */ onRestore?: () => void }) {
  const [slide, setSlide] = useState(0);
  const { key, title, body } = SLIDES[slide]!;
  const Art = ART[key];
  const last = slide === SLIDES.length - 1;
  const still = useStill();
  const sideBySide = useShortAndWide();
  const palette = usePalette();

  return (
    <Page
      max={WIDE_COLUMN_MAX}
      className="gap-2 px-5 pb-6 pt-6"
      contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 28, paddingVertical: 16 }}
      header={
        <View className="min-h-9 flex-row items-center">
          {slide === 0 ? (
            <View className="flex-1 flex-row items-center justify-between">
              <AssertLogo />
              {onRestore && (
                <Pressable accessibilityRole="button" onPress={onRestore} className="min-h-11 shrink justify-center rounded-full px-3 active:bg-secondary">
                  <Text className="text-center text-callout font-semibold text-bolt">Restore or help</Text>
                </Pressable>
              )}
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={() => setSlide((s) => Math.max(0, s - 1))}
              className="size-9 items-center justify-center rounded-full bg-secondary/80"
            >
              <ChevronLeft className="text-foreground" size={18} />
            </Pressable>
          )}
        </View>
      }
      footer={
        // The dots and buttons keep a phone's width on a wide screen, centred under the text. In
        // pixels: NativeWind's rem is 14, so max-w-sm would be 336 and narrow them on a phone too.
        <View className="w-full max-w-[420px] gap-5 self-center">
          <View className="flex-row justify-center gap-1.5">
            {SLIDES.map((s, i) => (
              <Pressable
                key={s.key}
                accessibilityRole="button"
                accessibilityLabel={`Screen ${i + 1}`}
                accessibilityState={{ selected: i === slide }}
                onPress={() => {
                  void haptic.select();
                  setSlide(i);
                }}
                hitSlop={8}
              >
                {/* The current dot stretches into a bar; width and colour ease between screens. */}
                <Animated.View
                  style={{
                    height: 8,
                    borderRadius: 999,
                    width: i === slide ? 24 : 8,
                    backgroundColor: i === slide ? palette.bolt : palette.border,
                    transitionProperty: still ? 'none' : ['width', 'backgroundColor'],
                    transitionDuration: 300,
                    transitionTimingFunction: EASE_OUT,
                  }}
                />
              </Pressable>
            ))}
          </View>
          <View className="gap-1">
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                void haptic.tap();
                if (last) onFinish();
                else setSlide((s) => s + 1);
              }}
              className="h-[52px] w-full items-center justify-center rounded-full bg-bolt active:opacity-90"
            >
              <Text textBreakStrategy="balanced" className="text-body font-semibold text-bolt-foreground">{last ? 'Get started' : 'Continue'}</Text>
            </Pressable>
            {/* On the last screen "Get started" already goes straight in, so the second action is
                the way back for someone who had a wallet before. */}
            {last && onRestore !== undefined ? (
              <Pressable accessibilityRole="button" onPress={onRestore} className="h-10 flex-row items-center justify-center self-center rounded-full px-4">
                <Text textBreakStrategy="balanced" className="text-footnote font-medium text-muted-foreground">
                  Already have a wallet? <Text className="font-semibold text-foreground">Restore it</Text>
                </Text>
              </Pressable>
            ) : (
              <Pressable accessibilityRole="button" onPress={onFinish} className="h-10 items-center justify-center self-center rounded-full px-4">
                <Text textBreakStrategy="balanced" className="text-footnote font-medium text-muted-foreground">Skip for now</Text>
              </Pressable>
            )}
          </View>
        </View>
      }
    >
      {/* On a short, wide screen (a tablet in landscape) the art sits beside the text, so the
          buttons stay on screen; otherwise above it. */}
      <View style={sideBySide && title !== undefined ? { flexDirection: 'row', alignItems: 'center', gap: 40, width: '100%' } : { width: '100%', alignItems: 'center', gap: 28 }}>
      <View style={sideBySide && title !== undefined ? { flex: 1, alignItems: 'center' } : { width: '100%', alignItems: 'center' }}>
        <Art key={`art-${slide}`} />
      </View>
      {title !== undefined && (
        // Keyed by screen, so the title and then the body rise in each time a screen is shown.
        <View key={`text-${slide}`} className={sideBySide ? 'items-start' : 'items-center'} style={sideBySide ? { flex: 1.15 } : undefined}>
          <Animated.View style={enter(still, 150)}>
            <Text accessibilityRole="header" textBreakStrategy="balanced" className={sideBySide ? 'max-w-sm text-left font-heading text-display text-foreground' : 'max-w-sm text-center font-heading text-display text-foreground'}>
              {title}
            </Text>
          </Animated.View>
          <Animated.View style={enter(still, 300)}>
            <Text textBreakStrategy="balanced" className={sideBySide ? 'mt-3 max-w-sm text-left text-body text-muted-foreground' : 'mt-3 max-w-sm text-center text-body text-muted-foreground'}>
              {body}
            </Text>
          </Animated.View>
        </View>
      )}
      </View>
    </Page>
  );
}
