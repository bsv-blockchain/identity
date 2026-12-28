import { Text, View } from 'react-native';
import { BookOpenCheck } from '../icons';

/** Port of prototype/components/brand/assert-logo.tsx: a blue tile with the mark, then the wordmark. */
export function AssertLogo() {
  return (
    <View className="flex-row items-center gap-2.5">
      <View className="size-7 items-center justify-center rounded-lg bg-bolt">
        <BookOpenCheck className="text-bolt-foreground" size={17} strokeWidth={2.1} />
      </View>
      <Text allowFontScaling={false} className="font-heading text-[19px] uppercase tracking-[3px] text-foreground">Assert</Text>
    </View>
  );
}
