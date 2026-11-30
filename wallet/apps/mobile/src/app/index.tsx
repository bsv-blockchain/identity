import { Text, View, useColorScheme } from 'react-native';
import { dark, light } from '@/theme/tokens';

// Placeholder home route. Tasks 9-11 replace it with the real screens.
export default function Home() {
  const t = useColorScheme() === 'dark' ? dark : light;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.neutral }}>
      <Text style={{ fontFamily: 'Chillax', fontSize: 28, color: t.onSurface }}>Assert</Text>
    </View>
  );
}
