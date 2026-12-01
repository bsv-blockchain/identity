import { Text, View } from 'react-native';
import { useTheme } from '@/components/ui';

export function PreviewBadge() {
  const t = useTheme();
  return (
    <View style={{ alignSelf: 'flex-start', borderWidth: 1, borderColor: t.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Text style={{ fontFamily: 'Chillax', fontSize: 12, color: t.onSurfaceMuted }}>Coming later</Text>
    </View>
  );
}
