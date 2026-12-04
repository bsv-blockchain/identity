import { Text, View } from 'react-native';
import type { CheckRowData } from '@/certificate/display';

/** One result line. A check that was not run shows a muted dash and is read as "Not checked", never as a pass. */
export function CheckRow({ check }: { check: CheckRowData }) {
  const pass = check.status === 'pass';
  return (
    <View
      accessible
      accessibilityLabel={`${pass ? 'Passed' : 'Not checked'}: ${check.label}`}
      className="flex-row items-center gap-3 border-b border-border py-3"
    >
      <Text className={`w-5 text-center text-[17px] ${pass ? 'text-positive' : 'text-muted-foreground'}`}>{pass ? '✓' : '—'}</Text>
      <Text className={`flex-1 text-[15px] leading-relaxed ${pass ? 'text-foreground' : 'text-muted-foreground'}`}>{check.label}</Text>
    </View>
  );
}
