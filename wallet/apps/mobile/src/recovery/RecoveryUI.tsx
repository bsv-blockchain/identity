import { router, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback } from 'react';
import { BackHandler, I18nManager, Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { InfoButton, type InfoTopic } from '@/components/InfoButton';
import { Page } from '@/components/Page';
import { BackButton, Button, TextButton, Title } from '@/components/ui';
import { ChevronRight, type LifeBuoy } from '@/components/icons';
import { haptic } from '@/platform/haptics';

type Icon = typeof LifeBuoy;
type Action = { label: string; onPress: () => void; disabled?: boolean; busy?: boolean };

export function RecoveryPage({
  title,
  body,
  children,
  primary,
  secondary,
  practice,
  back,
  art,
  info,
  guide,
  headerEnd,
}: {
  title: string;
  body: string;
  children?: ReactNode;
  primary?: Action;
  secondary?: Action;
  practice?: boolean;
  back?: () => void;
  art?: ReactNode;
  guide?: boolean;
  headerEnd?: ReactNode;
  info?: InfoTopic;
}) {
  const still = useReducedMotion();
  useFocusEffect(
    useCallback(() => {
      if (!back) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => sub.remove();
    }, [back])
  );

  return (
    <Page
      className="gap-2 px-5 pb-5 pt-4"
      header={
        <View className="h-11 flex-row items-center justify-between">
          <BackButton onPress={back ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} />
          {headerEnd}
          {practice && (
            <Text className="rounded-full bg-bolt/10 px-3 py-1.5 text-footnote font-semibold text-bolt">Practice only</Text>
          )}
        </View>
      }
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingVertical: guide ? 12 : 22 }}
      footer={
        primary || secondary ? (
          <View className="gap-1 pt-2">
            {primary && <Button size="lg" {...primary} />}
            {secondary && <TextButton tone="quiet" {...secondary} />}
          </View>
        ) : undefined
      }
    >
      <Animated.View entering={still ? undefined : FadeIn.duration(190)} className={guide ? 'gap-4' : 'gap-6'}>
        {art}
        {guide ? (
          <View className="items-center gap-2" accessibilityLiveRegion="polite">
            <Text accessibilityRole="header" textBreakStrategy="balanced" className="text-center font-heading text-display text-foreground">{title}</Text>
            <Text textBreakStrategy="balanced" className="max-w-[360px] text-center text-body text-muted-foreground">{body}</Text>
            {info && <InfoButton {...info} showTitle />}
          </View>
        ) : (
          <View className="gap-2" accessibilityLiveRegion="polite">
            {info ? (
              <View className="flex-row items-center gap-2">
                <View className="min-w-0 flex-1"><Title>{title}</Title></View>
                <InfoButton {...info} />
              </View>
            ) : <Title>{title}</Title>}
            <Text textBreakStrategy="balanced" className="text-body text-muted-foreground">
              {body}
            </Text>
          </View>
        )}
        {children}
      </Animated.View>
    </Page>
  );
}

export function Choice({
  icon: Icon,
  title,
  detail,
  onPress,
  value,
  expanded,
}: {
  icon: Icon;
  title: string;
  detail?: string;
  onPress: () => void;
  value?: string;
  expanded?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={() => {
        void haptic.select();
        onPress();
      }}
      className="min-h-[60px] flex-row items-center gap-4 rounded-3xl px-4 py-4 active:bg-secondary/60"
    >
      <Icon className="text-bolt" size={21} strokeWidth={1.8} />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body font-semibold text-foreground">{title}</Text>
        {detail && <Text className="text-footnote text-muted-foreground">{detail}</Text>}
      </View>
      {value && <Text className="text-footnote font-medium text-bolt">{value}</Text>}
      <ChevronRight className="text-muted-foreground/60" size={17} style={{ transform: [{ rotate: expanded ? '90deg' : I18nManager.isRTL ? '180deg' : '0deg' }] }} />
    </Pressable>
  );
}

export function Tip({ icon: Icon, title, body, info }: { icon: Icon; title: string; body: string; info?: InfoTopic }) {
  return (
    <View className="flex-row items-start gap-4">
      <Icon className="mt-1 text-bolt" size={22} strokeWidth={1.8} />
      <View className="min-w-0 flex-1 gap-1">
        <Text className="text-body font-semibold text-foreground">{title}</Text>
        <Text className="text-callout text-muted-foreground">{body}</Text>
      </View>
      {info && <InfoButton {...info} />}
    </View>
  );
}
