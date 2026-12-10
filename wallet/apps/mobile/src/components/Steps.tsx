import { Text, View } from 'react-native';

/** A titled card of numbered steps: what is about to happen, or what to do. */
export function Steps({ title, steps }: { title: string; steps: string[] }) {
  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-4">
      <Text className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{title}</Text>
      {steps.map((s, i) => (
        <View key={s} className="flex-row items-start gap-3">
          <View className="size-6 items-center justify-center rounded-full bg-secondary">
            <Text className="text-[12px] font-semibold text-foreground">{i + 1}</Text>
          </View>
          <Text className="min-w-0 flex-1 text-[15px] leading-relaxed text-foreground">{s}</Text>
        </View>
      ))}
    </View>
  );
}
