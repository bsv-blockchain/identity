import { type ReactNode, useEffect, useRef } from 'react';
import { AccessibilityInfo, Dimensions, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, FadeIn, useReducedMotion, withTiming, type EntryAnimationsValues } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SHEET_MAX, column } from './layout';

// Move just the height of the sheet. Ease to a stop at its bottom anchor.
function slideUp({ targetHeight }: EntryAnimationsValues) {
  'worklet';
  return {
    initialValues: { transform: [{ translateY: targetHeight }] },
    animations: { transform: [{ translateY: withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }) }] },
  };
}

/**
 * A bottom sheet for explanations and short decisions. It rises
 * from the bottom where the thumb already is, over a dimmed screen, instead of a system alert
 * in the middle. Tapping outside it or Android's back button closes it.
 */
export function Sheet({
  open,
  onClose,
  title,
  body,
  icon,
  centered = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body?: ReactNode;
  icon?: ReactNode;
  centered?: boolean;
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
  const heading = useRef<Text>(null);
  const scroll = useRef<ScrollView>(null);
  const lastTitle = useRef(title);
  // A new decision in the same modal should start at its heading.
  useEffect(() => {
    const changed = lastTitle.current !== title;
    lastTitle.current = title;
    if (!centered || !open || !changed) return;
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
  }, [centered, open, title]);
  return (
    <Modal
      visible={open}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      onShow={() => {
        if (heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
      }}
    >
      {/* One full-screen column: the dimmed backdrop fills it, the sheet sits at its foot. Sized to
          the screen: under edge-to-edge, Android lays a translucent modal out to the window above the
          navigation bar, which left the sheet floating that far above the bottom. */}
      <View style={{ height: screen.height, justifyContent: 'flex-end' }}>
        <Animated.View entering={still ? undefined : FadeIn.duration(180)} style={StyleSheet.absoluteFill}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} />
        </Animated.View>
        {/* On a tablet the sheet keeps a readable width, centred on the bottom edge. */}
        <Animated.View
          entering={still ? undefined : slideUp}
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          style={[column(SHEET_MAX), { maxHeight: win.height - insets.top - 12 }]}
        >
          <ScrollView
            ref={scroll}
            className="rounded-t-[28px] bg-background"
            style={{ flexGrow: 0 }}
            contentContainerClassName="gap-5 px-5 pt-3"
            contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
            keyboardShouldPersistTaps="handled"
            bounces={false}
          >
            <View className="h-1 w-10 self-center rounded-full bg-border" />
            <View className={centered ? 'items-center gap-3' : 'gap-3'}>
              {icon}
              <Text ref={heading} accessibilityRole="header" textBreakStrategy="balanced" className={`font-heading text-title text-foreground ${centered ? 'text-center' : ''}`}>
                {title}
              </Text>
              {body !== undefined && <Text textBreakStrategy="balanced" className={`text-body text-muted-foreground ${centered ? 'text-center' : ''}`}>{body}</Text>}
            </View>
            <View className="gap-1">{children}</View>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}
