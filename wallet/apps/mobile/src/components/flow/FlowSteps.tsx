import { Text, View } from 'react-native';
import { Check } from '../icons';

const STEPS = ['Scan', 'Chip', 'Certificate'] as const;

/**
 * Where the passport flow is: scan the photo page, read the chip, get the certificate. Three
 * labelled steps rather than a bare bar, so the user knows how much is left before starting.
 */
export function FlowSteps({ current }: { current: 0 | 1 | 2 }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={`Step ${current + 1} of ${STEPS.length}: ${STEPS[current]}`} className="flex-row items-center gap-2">
      {STEPS.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <View key={label} className="flex-1 gap-1.5">
            <View className={done ? 'h-1 rounded-full bg-positive' : active ? 'h-1 rounded-full bg-bolt' : 'h-1 rounded-full bg-border'} />
            <View className="flex-row items-center gap-1">
              {done && <Check className="text-positive" size={11} strokeWidth={3} />}
              <Text maxFontSizeMultiplier={1.3} className={active ? 'text-caption font-semibold text-foreground' : 'text-caption font-medium text-muted-foreground'}>
                {label}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}
