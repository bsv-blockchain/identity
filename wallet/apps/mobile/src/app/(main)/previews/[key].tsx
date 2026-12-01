import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { PreviewBadge } from '@/components/PreviewBadge';
import { Body, Screen, TextButton, Title, useTheme } from '@/components/ui';
import { previewByKey } from '@/previews/content';

/** A sketch of a later feature. Everything on it is plain text: no control here does anything. */
export default function PreviewScreen() {
  const t = useTheme();
  const { key } = useLocalSearchParams<{ key: string }>();
  const preview = previewByKey(String(key));

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false }} />
      {preview === undefined ? (
        <Body>This preview does not exist.</Body>
      ) : (
        <>
          <PreviewBadge />
          <Title>{preview.title}</Title>
          <Body>{preview.summary}</Body>
          {/* importantForAccessibility keeps the sketch out of the way; it is illustration, not UI. */}
          <View
            pointerEvents="none"
            style={{ opacity: 0.55, gap: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: t.border, borderRadius: 12, padding: 16 }}
          >
            {preview.sketch.map(s => (
              <View key={s.heading} style={{ gap: 6 }}>
                <Text style={{ fontFamily: 'Chillax', fontSize: 13, color: t.onSurfaceMuted }}>{s.heading}</Text>
                {s.lines.map(l => (
                  <Text key={l} style={{ fontFamily: 'Chillax', fontSize: 15, color: t.onSurface }}>
                    {l}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </>
      )}
      <TextButton label="Back" onPress={() => router.back()} />
    </Screen>
  );
}
