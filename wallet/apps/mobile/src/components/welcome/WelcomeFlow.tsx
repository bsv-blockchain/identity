import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AssertLogo } from './AssertLogo';
import { SLIDES, type SlideKey } from './content';
import { ChevronLeft } from './icons';
import { ActCheck, ActIntro, ActRead, ActVerified } from './slides';

const ART: Record<SlideKey, () => React.JSX.Element> = { intro: ActIntro, read: ActRead, check: ActCheck, verified: ActVerified };

/**
 * The first run, ported from prototype/components/welcome/welcome-flow.tsx: four screens,
 * the logo on the first and a back arrow after it, progress dots, one primary button and
 * "Skip for now" under it. Both "Get started" and Skip call `onFinish`, which leads to
 * wallet creation. The prototype's handle step and recover link are left out: 0.1 has
 * neither handles nor restore-from-phrase.
 */
export function WelcomeFlow({ onFinish }: { onFinish: () => void }) {
  const [slide, setSlide] = useState(0);
  const { key, title, body } = SLIDES[slide]!;
  const Art = ART[key];
  const last = slide === SLIDES.length - 1;

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-1 gap-2 px-5 pb-6 pt-6">
        <View className="h-9 flex-row items-center">
          {slide === 0 ? (
            <AssertLogo />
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

        <ScrollView style={{ flex: 1 }} overScrollMode="never" contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 28, paddingVertical: 16 }}>
          <Art key={`art-${slide}`} />
          {title !== undefined && (
            <View className="items-center">
              <Text className="max-w-sm text-center font-heading text-[28px] leading-tight text-foreground">{title}</Text>
              <Text className="mt-3 max-w-sm text-center text-[15px] leading-relaxed text-muted-foreground">{body}</Text>
            </View>
          )}
        </ScrollView>

        <View className="w-full gap-5">
          <View className="flex-row justify-center gap-1.5">
            {SLIDES.map((s, i) => (
              <Pressable
                key={s.key}
                accessibilityRole="button"
                accessibilityLabel={`Screen ${i + 1}`}
                accessibilityState={{ selected: i === slide }}
                onPress={() => setSlide(i)}
                className={i === slide ? 'h-2 w-6 rounded-full bg-bolt' : 'h-2 w-2 rounded-full bg-border'}
              />
            ))}
          </View>
          <View className="gap-1">
            <Pressable
              accessibilityRole="button"
              onPress={() => (last ? onFinish() : setSlide((s) => s + 1))}
              className="h-[52px] w-full items-center justify-center rounded-full bg-bolt active:opacity-90"
            >
              <Text className="text-base font-semibold text-bolt-foreground">{last ? 'Get started' : 'Continue'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onFinish} className="h-10 items-center justify-center self-center rounded-full px-4">
              <Text className="text-[13px] font-medium text-muted-foreground">Skip for now</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}
