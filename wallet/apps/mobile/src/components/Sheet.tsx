import type { ReactNode } from 'react';
import { Dimensions, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * A bottom sheet for a short decision (save your phrase first, delete everything): it rises
 * from the bottom where the thumb already is, over a dimmed screen, instead of a system alert
 * in the middle. Tapping outside it or Android's back button closes it.
 */
export function Sheet({
  open,
  onClose,
  title,
  body,
  icon,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body?: ReactNode;
  icon?: ReactNode;
  /** The actions, main one first. */
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const screen = Dimensions.get('screen');
  const still = useReducedMotion();
  return (
    <Modal visible={open} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {/* One full-screen column: the dimmed backdrop fills it, the sheet sits at its foot. Sized to
          the screen: under edge-to-edge, Android lays a translucent modal out to the window above the
          navigation bar, which left the sheet floating that far above the bottom. */}
      <View style={{ height: screen.height, justifyContent: 'flex-end' }}>
        <Animated.View entering={still ? undefined : FadeIn.duration(180)} style={StyleSheet.absoluteFill}>
          <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} />
        </Animated.View>
        <Animated.View entering={still ? undefined : SlideInDown.springify().damping(22).stiffness(220)}>
          <View className="gap-5 rounded-t-[28px] bg-background px-5 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
            <View className="h-1 w-10 self-center rounded-full bg-border" />
            <View className="gap-3">
              {icon}
              <Text accessibilityRole="header" textBreakStrategy="balanced" className="font-heading text-[22px] leading-tight text-foreground">
                {title}
              </Text>
              {body !== undefined && <Text className="text-[15px] leading-relaxed text-muted-foreground">{body}</Text>}
            </View>
            <View className="gap-1">{children}</View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
