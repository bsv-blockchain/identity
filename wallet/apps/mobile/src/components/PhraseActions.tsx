import { useState } from 'react';
import { Text, View } from 'react-native';
import { copyPhrase } from '@/onboarding/phraseExport';
import { Button } from './ui';

const EXPOSURE =
  "Writing the words on paper is the safest. A copied phrase leaves Assert's protection: other apps and your keyboard's clipboard history can see it.";

/** Copy, beside the written-down phrase (onboarding and Settings > Recovery phrase); see onboarding/phraseExport.ts. */
export function PhraseActions({ phrase }: { phrase: string }) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);
  return (
    <View className="gap-2">
      <Button
        label="Copy phrase"
        variant="secondary"
        onPress={() => void copyPhrase(phrase).then(() => setResult('copied'), () => setResult('failed'))}
      />
      {result !== null && (
        <Text textBreakStrategy="balanced" className={`text-footnote ${result === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`}>
          {result === 'copied' ? 'Copied. It is cleared from the clipboard after a minute.' : "That didn't work. Write the words down instead."}
        </Text>
      )}
      <Text className="text-caption text-muted-foreground">{EXPOSURE}</Text>
    </View>
  );
}
