import type { ReactNode } from 'react';
import { router } from 'expo-router';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { InfoButton, type InfoTopic } from './InfoButton';
import { Button, Screen, TextButton } from './ui';
import { enter, useStill } from './welcome/motion';
import { X, type KeyRound } from './icons';

type Action = { label: string; onPress: () => void; disabled?: boolean };

/** Shared task layout with optional progress and inline consent actions. */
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
  /** Progress sits in the navigation row above the title. */
  progress?: ReactNode;
  info?: InfoTopic;
  /** `close` for a step presented as a modal (the backup flow): an X instead of the back arrow. */
  back?: boolean | 'close';
  /** Absent when the step's content is the action (the backup check's choices). */
  primary?: Action & { busy?: boolean; variant?: 'destructive' | 'secondary' };
  secondary?: Action & { tone?: 'quiet' | 'destructive' };
}) {
  const still = useStill();
  const { height, width, fontScale } = useWindowDimensions();
  const illustrated = !!art && height >= 720 && height > width && fontScale <= 1.25;
  const actions = (footerControl || primary || secondary) && (
    <>
      {footerControl ?? (primary && <Button size="lg" {...primary} />)}
      {secondary && <TextButton tone="quiet" {...secondary} />}
    </>
  );
  return (
    <Screen
      back={back === true}
      toolbar={
        <>
          {back === 'close' ? <CloseButton /> : !back && !progress && (
            <View aria-hidden className="size-10 items-center justify-center rounded-2xl bg-bolt/10">
              <Icon className="text-bolt" size={22} strokeWidth={1.9} />
            </View>
          )}
          {progress && <View className="flex-1">{progress}</View>}
          {info && <InfoButton {...info} />}
        </>
      }
      title={title}
      body={body}
      art={illustrated && <View className="w-full max-w-[228px] self-center">{art}</View>}
      footer={inlineActions ? undefined : actions}
    >
      {children != null && (
        <Animated.View style={[{ gap: 16 }, enter(still, 70, 260)]}>
          {children}
        </Animated.View>
      )}
      {inlineActions && actions && <View className="gap-1">{actions}</View>}
    </Screen>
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
