import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { TextButton, useTheme } from '@/components/ui';
import { setFlow } from '@/flow/useFlowStore';
import { TEST_PASSPORTS, testPassportFlow } from './testPassport';

/** Dev only: skip the camera scan and chip read with a synthetic Utopia passport. */
export function DevTestPassports() {
  const t = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ fontFamily: 'Chillax', fontSize: 13, color: t.onSurfaceMuted }}>Dev: skip scan and chip</Text>
      {TEST_PASSPORTS.map(p => (
        <TextButton
          key={p.documentNo}
          label={`Use test passport: ${p.label}`}
          onPress={() => {
            setFlow({ ...testPassportFlow(p), sponsored: null, did: null });
            router.push('/flow/chip');
          }}
        />
      ))}
    </View>
  );
}
