import { Stack, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { BadgeCheck, Check } from '@/components/icons';
import { PreviewBadge } from '@/components/PreviewBadge';
import { Body, Card, Label, Screen, Title } from '@/components/ui';
import { previewByKey, type Preview } from '@/previews/content';

/** A sketch of a later feature. Everything on it is plain text: no control here does anything. */
export default function PreviewScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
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
          {preview.request !== undefined && <SampleRequest request={preview.request} />}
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

/**
 * The sample request as the consent screen will draw it: the business and its verified badge,
 * the reason, the required answer (fixed), the optional one (off), whether it is kept, and the
 * approve button at the foot. Greyed out and inert: a picture of a later screen.
 */
function SampleRequest({ request: r }: { request: NonNullable<Preview['request']> }) {
  return (
    <View pointerEvents="none" accessibilityLabel={`Sample request from ${r.from}`} className="gap-4 rounded-3xl border border-dashed border-border bg-card p-5 opacity-80">
      <Text className="text-caption font-semibold uppercase tracking-widest text-muted-foreground">Sample request</Text>
      <View className="flex-row items-center gap-3">
        <View className="size-11 items-center justify-center rounded-2xl bg-secondary">
          <Text textBreakStrategy="balanced" className="font-heading text-headline text-foreground">{r.from[0]}</Text>
        </View>
        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-1.5">
            <Text textBreakStrategy="balanced" className="text-headline font-semibold text-foreground">{r.from}</Text>
            <BadgeCheck className="text-bolt" size={16} />
          </View>
          <Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">{r.purpose}</Text>
        </View>
      </View>
      <View className="gap-2">
        <Text textBreakStrategy="balanced" className="text-footnote font-semibold text-foreground">Asks for</Text>
        {r.required.map((a) => (
          <Row key={a.label} label={a.label} shows={a.shows} on fixed />
        ))}
        {r.optional.map((a) => (
          <Row key={a.label} label={a.label} shows={a.shows} on={false} />
        ))}
      </View>
      <Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">{r.keeps}</Text>
      <View className="h-12 items-center justify-center rounded-full bg-bolt">
        <Text textBreakStrategy="balanced" className="text-body font-semibold text-bolt-foreground">Share</Text>
      </View>
    </View>
  );
}

function Row({ label, shows, on, fixed = false }: { label: string; shows: string; on: boolean; fixed?: boolean }) {
  return (
    <View className="flex-row items-center gap-3 rounded-2xl bg-secondary/60 px-3 py-2.5">
      <View className={on ? 'size-5 items-center justify-center rounded-md bg-bolt' : 'size-5 rounded-md border-2 border-border'}>
        {on && <Check className="text-bolt-foreground" size={12} strokeWidth={3} />}
      </View>
      <View className="min-w-0 flex-1">
        <Text textBreakStrategy="balanced" className="text-body font-medium text-foreground">{label}</Text>
        <Text className="text-caption text-muted-foreground">{fixed ? `${shows}, required` : `${shows}, optional`}</Text>
      </View>
    </View>
  );
}
