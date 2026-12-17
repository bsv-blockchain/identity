import { View } from 'react-native';
import Animated, { css } from 'react-native-reanimated';
import { useStill } from '../welcome/motion';

const PULSE = css.keyframes({
  '0%, 100%': { opacity: 1 },
  '50%': { opacity: 0.55 },
});

/**
 * Home's shape while the wallet unlocks and the certificates are read: the card, the button and
 * a row, as grey blocks that breathe. The real page then takes the same places instead of
 * appearing below a spinner.
 */
export function HomeSkeleton() {
  const still = useStill();
  return (
    <Animated.View
      accessibilityLabel="Loading your wallet"
      style={[
        { gap: 24 },
        still ? undefined : { animationName: PULSE, animationDuration: 1400, animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' },
      ]}
    >
      <View className="h-48 rounded-3xl bg-secondary" />
      <View className="h-[52px] rounded-full bg-secondary" />
      <View className="gap-2">
        <View className="h-5 w-32 rounded-md bg-secondary" />
        <View className="h-14 rounded-2xl bg-secondary" />
      </View>
    </Animated.View>
  );
}
