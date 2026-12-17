import type { ReactNode } from 'react';
import { router } from 'expo-router';
import { KeyboardAvoidingView, Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Page } from './Page';
import { BackButton, Button, TextButton } from './ui';
import { enter, useStill } from './welcome/motion';
import { X, type KeyRound } from './icons';

type Action = { label: string; onPress: () => void; disabled?: boolean };

/**
 * An onboarding step after the introduction (create, restore), laid out like the welcome flow
 * so the two read as one sequence: the back button on top, an icon tile over a balanced
 * heading and its explanation, the step's content, and the main action pinned at the bottom
 * with the alternative under it as quiet text, where "Skip for now" sits on the slides.
 *
 * The header, then the content, rise in one after the other when the step opens (still with
 * reduced motion). The bottom actions sit above the keyboard while a field is being typed in.
 */
export function OnboardingStep({
  icon: Icon,
  title,
  body,
  children,
  back = true,
  primary,
  secondary,
}: {
  icon: typeof KeyRound;
  title: string;
  body: ReactNode;
  children?: ReactNode;
  /** `close` for a step presented as a modal (the backup flow): an X instead of the back arrow. */
  back?: boolean | 'close';
  /** Absent when the step's content is the action (the backup check's choices). */
  primary?: Action & { busy?: boolean };
  secondary?: Action & { tone?: 'quiet' | 'destructive' };
}) {
  const still = useStill();
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <Page
        className="gap-2 px-5 pb-6 pt-6"
        contentContainerStyle={{ gap: 24, paddingTop: 20, paddingBottom: 16 }}
        header={
          <View className="h-9 flex-row items-center">
            {back === 'close' ? <CloseButton /> : back && <BackButton />}
          </View>
        }
        footer={
          <View className="w-full gap-1 pt-3">
            {primary !== undefined && (
              <Button
                size="lg"
                label={primary.label}
                onPress={primary.onPress}
                busy={primary.busy}
                disabled={primary.disabled}
              />
            )}
            {secondary !== undefined ? (
              <TextButton tone={secondary.tone ?? 'quiet'} label={secondary.label} onPress={secondary.onPress} disabled={secondary.disabled} />
            ) : (
              // Keeps the main button at the same height on every step.
              <View className="h-11" />
            )}
          </View>
        }
      >
        <View className="gap-4">
          <Animated.View style={enter(still, 0, 450)}>
            <View className="size-12 items-center justify-center rounded-2xl bg-secondary">
              <Icon className="text-foreground" size={22} strokeWidth={1.9} />
            </View>
          </Animated.View>
          <View className="gap-2">
            <Animated.View style={enter(still, 80)}>
              <Text accessibilityRole="header" textBreakStrategy="balanced" className="font-heading text-[28px] leading-tight text-foreground">
                {title}
              </Text>
            </Animated.View>
            <Animated.View style={enter(still, 160)}>
              <Text className="text-[15px] leading-relaxed text-muted-foreground">{body}</Text>
            </Animated.View>
          </View>
        </View>
        {children !== undefined && (
          <Animated.View style={[{ gap: 16 }, enter(still, 260)]}>
            {children}
          </Animated.View>
        )}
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
