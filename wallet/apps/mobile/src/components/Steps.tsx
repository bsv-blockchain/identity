import { Text, View } from 'react-native';
import { Card, Label } from './ui';

/** A titled card of numbered steps: what is about to happen, or what to do. */
export function Steps({ title, steps }: { title: string; steps: string[] }) {
  return (
    <Card>
      <Label>{title}</Label>
      {steps.map((s, i) => (
        <View key={s} className="flex-row items-start gap-3">
          <View className="size-6 items-center justify-center rounded-full bg-secondary">
            <Text className="text-caption font-semibold text-foreground">{i + 1}</Text>
          </View>
          <Text textBreakStrategy="balanced" className="min-w-0 flex-1 text-body text-foreground">{s}</Text>
        </View>
      ))}
    </Card>
  );
}
