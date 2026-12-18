import { useNetInfo } from '@react-native-community/netinfo';
import { Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TriangleAlert } from './icons';

/**
 * A small notice at the top while the phone has no connection: the verification service, the
 * DID step and the wallet's Monitor all need one, and a spinner that never ends says nothing.
 * Shown only when NetInfo is sure (`false`, not the unknown `null` at start-up).
 */
export function OfflineBar() {
  const { isConnected } = useNetInfo();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  if (isConnected !== false) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 6, left: 0, right: 0, alignItems: 'center' }}>
      <Animated.View entering={still ? undefined : FadeIn} exiting={still ? undefined : FadeOut}>
        <View accessibilityRole="alert" className="flex-row items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5">
          <TriangleAlert className="text-background" size={13} />
          <Text maxFontSizeMultiplier={1.3} className="text-caption font-medium text-background">
            No internet connection
          </Text>
        </View>
      </Animated.View>
    </View>
  );
}
