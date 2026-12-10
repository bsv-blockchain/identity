import { useState } from 'react';
import { Text, View } from 'react-native';
import { copyPhrase, savePhrase } from '@/onboarding/phraseExport';
import { Button } from './ui';

const EXPOSURE =
  "A copy or a file is outside Assert's protection: other apps and your keyboard's clipboard history can see a copied phrase, and a file is only as safe as the place you keep it. Writing the words on paper is the safest.";

const RESULT = {
  copied: 'Copied. It is cleared from the clipboard after a minute.',
  saved: 'Saved.',
  unverified: "The file didn't read back as written. Save it again, or write the words down.",
  failed: "That didn't work. Try again, or write the words down.",
} as const;

/**
 * Copy and save, beside the written-down phrase (onboarding and Settings > Recovery phrase).
 * Says what each exposes; see onboarding/phraseExport.ts.
 */
export function PhraseActions({ phrase }: { phrase: string }) {
  const [result, setResult] = useState<keyof typeof RESULT | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<keyof typeof RESULT | null>) => {
    setBusy(true);
    setResult(null);
    try {
      setResult(await action());
    } catch {
      setResult('failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="gap-2">
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button label="Copy phrase" variant="secondary" disabled={busy} onPress={() => void run(async () => (await copyPhrase(phrase), 'copied'))} />
        </View>
        <View className="flex-1">
          <Button
            label="Save to a file"
            variant="secondary"
            disabled={busy}
            onPress={() => void run(async () => {
              const r = await savePhrase(phrase);
              return r === 'cancelled' ? null : r;
            })}
          />
        </View>
      </View>
      {result !== null && (
        <Text className={`text-[13px] ${result === 'unverified' || result === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`}>{RESULT[result]}</Text>
      )}
      <Text className="text-[12px] leading-relaxed text-muted-foreground">{EXPOSURE}</Text>
    </View>
  );
}
