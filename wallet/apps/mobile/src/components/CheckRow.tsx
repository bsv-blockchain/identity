import { Text, View } from 'react-native';
import { useTheme } from '@/components/ui';
import type { CheckRowData } from '@/certificate/display';

/** One result line. A check that was not run shows a muted dash and is read as "Not checked", never as a pass. */
export function CheckRow({ check }: { check: CheckRowData }) {
  const t = useTheme();
  const pass = check.status === 'pass';
  return (
    <View
      accessible
      accessibilityLabel={`${pass ? 'Passed' : 'Not checked'}: ${check.label}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.border }}
    >
      <Text style={{ width: 20, textAlign: 'center', fontFamily: 'Chillax', fontSize: 18, color: pass ? t.success : t.onSurfaceMuted }}>
        {pass ? '✓' : '—'}
      </Text>
      <Text style={{ flex: 1, fontFamily: 'Chillax', fontSize: 15, lineHeight: 21, color: pass ? t.onSurface : t.onSurfaceMuted }}>
        {check.label}
      </Text>
    </View>
  );
}
