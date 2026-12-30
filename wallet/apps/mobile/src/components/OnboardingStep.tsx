import type { ReactNode } from 'react';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { InfoButton, type InfoTopic } from './InfoButton';
import { Page } from './Page';
import { BackButton, Button, TextButton } from './ui';
import { enter, useStill } from './welcome/motion';
import { X, type KeyRound } from './icons';

type Action = { label: string; onPress: () => void; disabled?: boolean };

/**
 * An onboarding step after the introduction (create, restore), laid out like the welcome flow
 * so the two read as one sequence: the back button on top, an icon tile over a balanced
 * heading and its explanation, the step's content, and the main action pinned at the bottom
 * with the alternative under it as quiet text, where "Skip to wallet setup" sits on the slides.
 *
 * The header, then the content, rise in one after the other when the step opens (still with
 * reduced motion). The bottom actions sit above the keyboard while a field is being typed in.
 */
export function OnboardingStep({
  icon: Icon,
  art,
  footerControl,
  inlineActions = false,
  title,
  body,
  children,
  progress,
  info,
  back = true,
  primary,
  secondary,
}: {
  icon: typeof KeyRound;
  /** Optional decorative scene. The heading carries the meaning at every size. */
  art?: ReactNode;
  footerControl?: ReactNode;
  /** Keep consent and its action together in the scroll view. */
  inlineActions?: boolean;
  title: string;
  body: ReactNode;
  children?: ReactNode;
  /** Above the icon: where this step sits in a longer flow (the passport flow's FlowSteps). */
  progress?: ReactNode;
  info?: InfoTopic;
  /** `close` for a step presented as a modal (the backup flow): an X instead of the back arrow. */
  back?: boolean | 'close';
  /** Absent when the step's content is the action (the backup check's choices). */
  primary?: Action & { busy?: boolean; variant?: 'destructive' | 'secondary' };
  secondary?: Action & { tone?: 'quiet' | 'destructive' };
}) {
  const still = useStill();
  const keyboard = useAndroidKeyboardInset();
  const { height, width, fontScale } = useWindowDimensions();
  const compact = height < 720 || fontScale > 1.25 || keyboard > 0;
  const illustrated = !!art && !compact && height > width;
  const actions = (footerControl || primary || secondary) && (
    <View className="w-full gap-1 pt-2">
      {footerControl ?? (primary && <Button size="lg" {...primary} />)}
      {secondary && <TextButton tone="quiet" {...secondary} />}
    </View>
  );
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, paddingBottom: keyboard }}>
      <Page
        className={compact ? 'gap-1 px-5 py-2' : 'gap-2 px-5 pb-5 pt-4'}
        // Short content sits in the middle of the space above the buttons, a little above true
        // centre; content taller than the screen scrolls from the top as usual.
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: compact ? 14 : 22, paddingVertical: compact ? 10 : 22 }}
        header={
          <View className="min-h-9 flex-row items-center">
            {back === 'close' ? <CloseButton /> : back && <BackButton />}
            {/* Where this step sits in a longer flow, beside the back button, so it stays at the top. */}
            {progress !== undefined && <View className={back === false ? 'flex-1' : 'ml-4 flex-1'}>{progress}</View>}
            {!progress && <View className="flex-1" />}
            {info && <InfoButton {...info} />}
          </View>
        }
        footer={inlineActions ? undefined : actions}
      >
        <View className={compact ? 'gap-2' : 'gap-4'}>
          {illustrated ? <View className="w-full max-w-[228px] self-center">{art}</View> : !compact && (
            <View className="size-12 items-center justify-center rounded-2xl bg-bolt/10">
              <Icon className="text-bolt" size={23} strokeWidth={1.9} />
            </View>
          )}
          <Animated.View style={enter(still, 0, 320)} className="gap-2">
            <Text accessibilityRole="header" textBreakStrategy="balanced"
              className={illustrated ? 'text-center font-heading text-display text-foreground' : 'font-heading text-display text-foreground'}>
              {title}
            </Text>
            <Text textBreakStrategy="balanced" className={illustrated
              ? 'text-center text-body text-muted-foreground' : 'text-body text-muted-foreground'}>{body}</Text>
          </Animated.View>
        </View>
        {children !== undefined && (
          <Animated.View style={[{ gap: 16 }, enter(still, 100, 320)]}>
            {children}
          </Animated.View>
        )}
        {inlineActions && actions}
      </Page>
    </KeyboardAvoidingView>
  );
}

function CloseButton() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close"
      onPress={() => router.back()}
      hitSlop={8}
      className="size-9 items-center justify-center rounded-full bg-secondary/80"
    >
      <X className="text-foreground" size={18} />
    </Pressable>
  );
}

/**
 * Android, edge-to-edge: the window no longer resizes for the keyboard, and KeyboardAvoidingView's
 * padding was left stale after the keyboard closed (the footer's buttons then stopped taking
 * taps). So on Android the step is padded by the keyboard's height from the keyboard events,
 * less the bottom inset the page already keeps clear. iOS keeps KeyboardAvoidingView.
 */
export function useAndroidKeyboardInset(): number {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height === 0 ? 0 : Math.max(0, height - insets.bottom);
}
