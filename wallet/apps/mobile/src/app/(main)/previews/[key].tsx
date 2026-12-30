import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { PreviewBadge } from '@/components/PreviewBadge';
import { Body, Card, Label, Screen, Title } from '@/components/ui';
import { previewByKey } from '@/previews/content';

/** A sketch of a later feature. Everything on it is plain text: no control here does anything. */
export default function PreviewScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  if (key === 'share') return <Redirect href="/share" />;
  const preview = previewByKey(String(key));

  return (
    <Screen back>
      <Stack.Screen options={{ headerShown: false }} />
      {preview === undefined ? (
        <Body>This preview does not exist.</Body>
      ) : (
        <>
          <PreviewBadge />
          <Title>{preview.title}</Title>
          <Body>{preview.summary}</Body>
          {/* importantForAccessibility keeps the sketch out of the way; it is illustration, not UI. */}
          <View pointerEvents="none" className="opacity-60">
            <Card dashed>
              {preview.sketch.map(s => (
                <View key={s.heading} className="gap-1.5">
                  <Label>{s.heading}</Label>
                  {s.lines.map(l => (
                    <Body key={l}>{l}</Body>
                  ))}
                </View>
              ))}
            </Card>
          </View>
        </>
      )}
    </Screen>
  );
}
