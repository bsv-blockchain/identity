import type { ReactNode } from 'react';
import { Pressable, ScrollView, Text, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dark, light, type ThemeTokens } from '@/theme/tokens';

export function useTheme(): ThemeTokens {
  return useColorScheme() === 'dark' ? dark : light;
}

export function Screen({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.neutral }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Title({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={{ fontFamily: 'Chillax', fontSize: 28, color: t.onSurface }}>{children}</Text>;
}

export function Body({ children, color }: { children: ReactNode; color?: string }) {
  const t = useTheme();
  return <Text style={{ fontFamily: 'Chillax', fontSize: 16, lineHeight: 22, color: color ?? t.onSurface }}>{children}</Text>;
}

export function Button({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={{ backgroundColor: t.primary, opacity: disabled ? 0.5 : 1, borderRadius: 12, paddingVertical: 14, alignItems: 'center' }}
    >
      <Text style={{ fontFamily: 'Chillax', fontSize: 17, color: '#ffffff' }}>{label}</Text>
    </Pressable>
  );
}

export function TextButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} style={{ paddingVertical: 12, alignItems: 'center', opacity: disabled ? 0.5 : 1 }}>
      <Text style={{ fontFamily: 'Chillax', fontSize: 16, color: t.primary }}>{label}</Text>
    </Pressable>
  );
}
