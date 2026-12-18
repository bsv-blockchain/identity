import type { ReactNode } from 'react';
import { Dimensions, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SHEET_MAX, column } from './layout';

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
  // The screen's full height in the current orientation. The window's height can leave out the
  // navigation bar, and the screen's own size isn't updated on rotation on Android, so the
  // screen's edges are taken and turned to match the window.
  const win = useWindowDimensions();
  const edges = Dimensions.get('screen');
  const long = Math.max(edges.width, edges.height);
  const short = Math.min(edges.width, edges.height);
  const screen = { height: Math.max(win.height, win.width > win.height ? short : long) };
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
        {/* On a tablet the sheet keeps a readable width, centred on the bottom edge. */}
        <Animated.View entering={still ? undefined : SlideInDown.springify().damping(22).stiffness(220)} style={column(SHEET_MAX)}>
          <View className="gap-5 rounded-t-[28px] bg-background px-5 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
            <View className="h-1 w-10 self-center rounded-full bg-border" />
            <View className="gap-3">
              {icon}
              <Text accessibilityRole="header" textBreakStrategy="balanced" className="font-heading text-title text-foreground">
                {title}
              </Text>
              {body !== undefined && <Text textBreakStrategy="balanced" className="text-body text-muted-foreground">{body}</Text>}
            </View>
            <View className="gap-1">{children}</View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
