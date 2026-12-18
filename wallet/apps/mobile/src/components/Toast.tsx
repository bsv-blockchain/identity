import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, Info, TriangleAlert } from './icons';

/*
 * Toasts, after Sonner: short confirmations ("Copied", "Wallet restored") as a pill, and an
 * explanation with a title and a line or two of description (what a card's level means) as a
 * card. One at a time, at the top; tapping one dismisses it. Each is also announced to screen
 * readers, which do not see a view that appears and goes on its own.
 */

type Tone = 'success' | 'info' | 'error';
type Item = { id: number; message: string; tone: Tone; description?: string };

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

/**
 * Shows a toast; replaces the one on screen. With a description it stays longer, long enough to
 * read two sentences.
 */
export function toast(message: string, tone: Tone = 'success', description?: string) {
  if (timer !== null) clearTimeout(timer);
  set({ id: next++, message, tone, ...(description !== undefined ? { description } : {}) });
  AccessibilityInfo.announceForAccessibility(description === undefined ? message : `${message}. ${description}`);
  timer = setTimeout(() => set(null), description === undefined ? 2600 : 6500);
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
  const Icon = item.tone === 'error' ? TriangleAlert : item.tone === 'info' ? Info : Check;
  const iconClass = item.tone === 'error' ? 'text-destructive' : item.tone === 'success' ? 'text-positive' : 'text-bolt';
  const rich = item.description !== undefined;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, alignItems: 'center' }}>
      <Animated.View
        key={item.id}
        entering={still ? undefined : FadeInUp.duration(260)}
        exiting={still ? undefined : FadeOutUp.duration(200)}
        style={rich ? { width: '100%', maxWidth: 440 } : undefined}
      >
        <Pressable
          accessibilityRole="alert"
          onPress={() => set(null)}
          className={
            rich
              ? 'flex-row items-start gap-3 rounded-2xl border border-border bg-card px-4 py-3.5'
              : 'flex-row items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5'
          }
          style={{ boxShadow: '0px 10px 30px -12px rgba(0, 0, 0, 0.35)' }}
        >
          <View className={rich ? 'pt-0.5' : undefined}>
            <Icon className={iconClass} size={rich ? 18 : 16} />
          </View>
          <View className={rich ? 'min-w-0 flex-1 gap-0.5' : undefined}>
            <Text maxFontSizeMultiplier={1.4} className={rich ? 'text-callout font-semibold text-foreground' : 'text-callout font-medium text-foreground'}>
              {item.message}
            </Text>
            {rich && (
              <Text maxFontSizeMultiplier={1.4} textBreakStrategy="balanced" className="text-footnote text-muted-foreground">
                {item.description}
              </Text>
            )}
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}
