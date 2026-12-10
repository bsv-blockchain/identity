import { Text, View } from 'react-native';
import type { DocCell } from '@/certificate/detail';

/** The Document grid, two columns, after the prototype's assertion-result.tsx: the passport's details as read or certified. */
export function DocumentGrid({ cells }: { cells: DocCell[] }) {
  return (
    <View className="flex-row flex-wrap rounded-2xl border border-border bg-card px-4 pt-4">
      {cells.map((c) => (
        <View key={c.label} className="mb-3 w-1/2 pr-3">
          <Text className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{c.label}</Text>
          {/* Never truncated: these are the values to check against the passport in hand. */}
          <Text className="mt-0.5 text-[15px] text-foreground">
            {c.flag !== undefined ? `${c.flag}  ` : ''}
            {c.value}
          </Text>
        </View>
      ))}
    </View>
  );
}
