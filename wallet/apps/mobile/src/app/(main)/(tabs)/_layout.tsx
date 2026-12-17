import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Settings, ShieldCheck } from '@/components/icons';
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

function TabBar({ state, navigation }: TabBarProps) {
  return (
    <SafeAreaView edges={['bottom']} className="border-t border-border bg-background">
      <View className="flex-row items-stretch">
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
              className="flex-1 items-center gap-1 py-2.5"
            >
              <View className={active ? 'h-7 w-12 items-center justify-center rounded-full bg-bolt' : 'h-7 w-12 items-center justify-center rounded-full'}>
                <Icon className={active ? 'text-bolt-foreground' : 'text-muted-foreground'} size={18} strokeWidth={active ? 2.4 : 2} />
              </View>
              {/* Capped: past this the labels collide and the bar grows over the content. */}
              <Text maxFontSizeMultiplier={1.3} className={active ? 'text-[11px] font-medium text-foreground' : 'text-[11px] font-medium text-muted-foreground'}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}
