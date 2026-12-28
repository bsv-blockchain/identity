import { useCallback } from 'react';
import { useFocusEffect, router } from 'expo-router';
import { Text, View } from 'react-native';
import { EyeOff, LifeBuoy, PenLine, Timer } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { dropWords, setAfterBackup, takeAfterBackup } from '@/backup/session';

/**
 * The backup flow's first step: what the phrase is for and what to have ready. Reached from
 * home's "Finish setting up", Settings > Recovery phrase, or "Scan a document" before a backup.
 */
export default function BackupIntro() {
  useFocusEffect(useCallback(() => { dropWords(); }, []));
  const close = () => {
    // Not now: nothing waits for the backup any more.
    setAfterBackup(null);
    takeAfterBackup();
    router.back();
  };
  return (
    <OnboardingStep
      icon={LifeBuoy}
      back="close"
      title="Save your recovery phrase"
      body="24 words that bring your wallet back if you lose this phone. Without them, nobody can recover it, not even us."
      primary={{ label: "I'm ready", onPress: () => router.push('/backup/reveal') }}
      secondary={{ label: 'Not now', onPress: close }}
    >
      <Tip icon={PenLine} title="Have paper and a pen ready" body="Keep the paper separate from this phone. Choose a safe place you can reach if the phone is lost." />
      <Tip icon={EyeOff} title="Make sure nobody can see your screen" body="Anyone with the words controls your wallet. Use headphones with a screen reader." />
      <Tip icon={Timer} title="It takes about two minutes" body="Six words at a time, then three quick questions to check them." />
    </OnboardingStep>
  );
}

function Tip({ icon: Icon, title, body }: { icon: typeof LifeBuoy; title: string; body: string }) {
  return (
    <View className="flex-row items-start gap-3">
      <View className="mt-0.5 size-9 items-center justify-center rounded-xl bg-secondary">
        <Icon className="text-muted-foreground" size={16} />
      </View>
      <View className="min-w-0 flex-1">
        <Text textBreakStrategy="balanced" className="text-callout font-semibold text-foreground">{title}</Text>
        <Text textBreakStrategy="balanced" className="mt-0.5 text-footnote text-muted-foreground">{body}</Text>
      </View>
    </View>
  );
}
