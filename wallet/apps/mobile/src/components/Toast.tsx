import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, TriangleAlert } from './icons';

/*
 * Short confirmations ("Copied", "Recovery phrase saved") that do not need a screen or a
 * dialog. One at a time, at the top, for a few seconds; tapping one dismisses it. Each is also
 * announced to screen readers, which do not see a view that appears and goes on its own.
 */

type Tone = 'success' | 'info' | 'error';
type Item = { id: number; message: string; tone: Tone };

let next = 1;
let current: Item | null = null;
const listeners = new Set<(item: Item | null) => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function set(item: Item | null) {
  current = item;
  for (const l of listeners) l(item);
}

/**
 * After copying: Android 13 and later show their own clipboard preview, so a toast there would say
 * the same thing twice. Elsewhere (iOS, older Android) the app confirms the copy itself.
 */
export function copiedToast(message: string) {
  if (Platform.OS === 'android' && typeof Platform.Version === 'number' && Platform.Version >= 33) return;
  toast(message);
}

/** Shows a toast; replaces the one on screen. */
export function toast(message: string, tone: Tone = 'success') {
  if (timer !== null) clearTimeout(timer);
  set({ id: next++, message, tone });
  AccessibilityInfo.announceForAccessibility(message);
  timer = setTimeout(() => set(null), 2600);
}

/** Render once, after the root navigator. */
export function ToastHost() {
  const [item, setItem] = useState<Item | null>(current);
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  useEffect(() => {
    listeners.add(setItem);
    return () => {
      listeners.delete(setItem);
    };
  }, []);
  if (item === null) return null;
  const Icon = item.tone === 'error' ? TriangleAlert : Check;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, alignItems: 'center' }}>
      <Animated.View key={item.id} entering={still ? undefined : FadeInUp.duration(260)} exiting={still ? undefined : FadeOutUp.duration(200)}>
        <Pressable
          accessibilityRole="alert"
          onPress={() => set(null)}
          className="flex-row items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5"
          style={{ boxShadow: '0px 8px 24px -10px rgba(0, 0, 0, 0.35)' }}
        >
          <Icon className={item.tone === 'error' ? 'text-destructive' : item.tone === 'success' ? 'text-positive' : 'text-muted-foreground'} size={16} />
          <Text textBreakStrategy="balanced" maxFontSizeMultiplier={1.4} className="text-callout font-medium text-foreground">
            {item.message}
          </Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}
