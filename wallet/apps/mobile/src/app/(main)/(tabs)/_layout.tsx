import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Settings, ShieldCheck } from '@/components/icons';
import { haptic } from '@/platform/haptics';
import Animated from 'react-native-reanimated';
import { EASE_OUT, usePalette, useStill } from '@/components/welcome/motion';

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

function TabBar({ state, navigation }: TabBarProps) {
  const { bolt } = usePalette();
  const still = useStill();
  return (
    <SafeAreaView edges={['bottom']} className="border-t border-border bg-background">
      {/* Capped and centred, so the tabs sit together on a wide screen instead of at its edges. */}
      <View className="w-full max-w-md flex-row items-stretch self-center px-6">
        {state.routes.map((route, i) => {
          const tab = TABS[route.name];
          if (tab === undefined) return null;
          const active = state.index === i;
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
              className="min-h-[60px] flex-1 items-center justify-center gap-1 pb-1.5 pt-2.5"
            >
              {/* The pill eases in behind the active icon. */}
              <Animated.View
                style={{
                  height: 32,
                  width: active ? 60 : 44,
                  borderRadius: 16,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? bolt : 'transparent',
                  transitionProperty: still ? 'none' : ['width', 'backgroundColor'],
                  transitionDuration: 260,
                  transitionTimingFunction: EASE_OUT,
                }}
              >
                <Icon className={active ? 'text-bolt-foreground' : 'text-muted-foreground'} size={20} strokeWidth={active ? 2.3 : 1.9} />
              </Animated.View>
              {/* Capped: past this the labels collide and the bar grows over the content. */}
              <Text maxFontSizeMultiplier={1.3} className={active ? 'text-caption font-semibold text-foreground' : 'text-caption font-medium text-muted-foreground'}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}
