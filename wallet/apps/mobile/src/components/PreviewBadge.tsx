import { Text, View } from 'react-native';

export function PreviewBadge() {
  return (
    <View className="self-start rounded-full border border-border px-3 py-1">
      <Text className="text-[12px] font-semibold text-muted-foreground">Coming later</Text>
    </View>
  );
}
