import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft } from '@/components/icons';
import { revealBackupPhrase } from '@/platform/wallet';

/**
 * Settings > Recovery phrase. Unlocks with the device check, shows the 24 words, and drops them
 * on blur and unmount. The (main) layout covers this screen in the app switcher.
 */
export default function RecoveryPhrase() {
  const [words, setWords] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      setError(null);
      revealBackupPhrase()
        .then((p) => live && setWords(p.split(' ')))
        .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'Could not show your recovery phrase.'));
      return () => {
        live = false;
        setWords(null);
      };
    }, [])
  );

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView overScrollMode="never" contentContainerClassName="gap-5 px-4 pb-10 pt-4">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          className="size-9 items-center justify-center rounded-full bg-secondary/80"
        >
          <ChevronLeft className="text-foreground" size={18} />
        </Pressable>
        <View className="gap-2">
          <Text className="font-heading text-[28px] font-semibold text-foreground">Recovery phrase</Text>
          <Text className="text-[14px] leading-relaxed text-muted-foreground">
            These 24 words are your wallet key. Anyone who has them controls your DID. Do not take a screenshot.
          </Text>
        </View>
        {error !== null && <Text className="text-[13px] text-destructive">{error}</Text>}
        {words !== null && (
          <View className="flex-row flex-wrap gap-2">
            {words.map((w, i) => (
              <View key={i} className="w-[31%] rounded-lg border border-border bg-card px-2.5 py-2">
                <Text className="text-[15px] text-foreground">
                  <Text className="text-muted-foreground">{i + 1}. </Text>
                  {w}
                </Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
