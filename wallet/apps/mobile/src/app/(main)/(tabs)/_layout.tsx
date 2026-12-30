import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { I18nManager, Pressable, Text, View } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Settings, ShieldCheck } from '@/components/icons';
import { usePalette, useStill } from '@/components/welcome/motion';
import { haptic } from '@/platform/haptics';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS: Record<string, { label: string; icon: typeof ShieldCheck }> = {
  index: { label: 'Identity', icon: ShieldCheck },
  settings: { label: 'Settings', icon: Settings },
};

/**
 * The tab bar, ported from prototype/components/shell/bottom-nav.tsx with only the tabs 0.1 can
 * fill; Handles, Documents and Activity join as their screens arrive. The passport flow screens
 * sit in the (main) stack above this group, so the camera and chip steps never have a tab bar
 * under them.
 */
export default function TabsLayout() {
  return <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} />} />;
}

const glide = cubicBezier(0.32, 0.12, 0.16, 1);

// One glow travels with the selection. Its own width is exactly one tab,
// so percentage translations stay aligned on rotation and on tablets.
function TabGlow({ index, count }: { index: number; count: number }) {
  const { bolt } = usePalette();
  const still = useStill();
  return (
    <Animated.View
      pointerEvents="none"
      aria-hidden
      style={{
        position: 'absolute',
        start: 0,
        top: 0,
        bottom: 0,
        width: `${100 / count}%`,
        transform: [{ translateX: `${index * (I18nManager.isRTL ? -100 : 100)}%` }],
        transitionProperty: still ? 'none' : 'transform',
        transitionDuration: 380,
        transitionTimingFunction: glide,
      }}
    >
      <Svg viewBox="0 0 200 100" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id="tabGlow" cx="50%" cy="100%" rx="50%" ry="100%">
            <Stop offset="0" stopColor={bolt} stopOpacity={0.2} />
            <Stop offset="0.4" stopColor={bolt} stopOpacity={0.13} />
            <Stop offset="0.75" stopColor={bolt} stopOpacity={0.04} />
            <Stop offset="1" stopColor={bolt} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={200} height={100} fill="url(#tabGlow)" />
      </Svg>
    </Animated.View>
  );
}

function TabBar({ state, navigation }: TabBarProps) {
  const { bottom } = useSafeAreaInsets();
  const routes = state.routes.filter(route => TABS[route.name] !== undefined);
  const selected = routes.indexOf(state.routes[state.index]);
  return (
    <View className="border-t border-border bg-background px-6">
      {/* The glow extends behind the home indicator. Only the buttons need bottom padding. */}
      <View className="w-full max-w-[400px] flex-row self-center" style={{ paddingBottom: bottom }}>
        {selected >= 0 && <TabGlow index={selected} count={routes.length} />}
        {routes.map((route, i) => {
          const tab = TABS[route.name];
          const active = selected === i;
          const Icon = tab.icon;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: active }}
              onPress={() => {
                const e = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!active && !e.defaultPrevented) {
                  void haptic.select();
                  navigation.navigate(route.name);
                }
              }}
              className="min-h-[68px] flex-1 items-center justify-center gap-1.5 pb-2 pt-3"
            >
              <Icon className={active ? 'text-bolt' : 'text-muted-foreground'} size={23} strokeWidth={active ? 2.3 : 1.8} />
              {/* Capped: past this the labels collide and the bar grows over the content. */}
              <Text maxFontSizeMultiplier={1.3} className={active ? 'text-caption font-semibold text-foreground' : 'text-caption font-medium text-muted-foreground'}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
