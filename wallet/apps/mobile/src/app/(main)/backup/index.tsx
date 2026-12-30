import { useCallback } from 'react';
import { useFocusEffect, router } from 'expo-router';
import { Text, View } from 'react-native';
import { EyeOff, LifeBuoy, PenLine, Timer } from '@/components/icons';
import { Illustration } from '@/components/welcome/slides';
import { OnboardingStep } from '@/components/OnboardingStep';
import { backupInfo } from '@/recovery/topics';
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
      art={<Illustration scene="key" compact />}
      back="close"
      title="Save your 24 words"
      info={backupInfo}
      body="These words bring your wallet key back if you lose this phone. Assert can’t reset them."
      primary={{ label: 'I’m ready', onPress: () => router.push('/backup/reveal') }}
      secondary={{ label: 'Not now', onPress: close }}
    >
      <Tip icon={PenLine} title="Get a pen and paper" body="Keep the paper safe and away from this phone." />
      <Tip icon={EyeOff} title="Find a private spot" body="Anyone with the words controls your wallet. Use headphones with a screen reader." />
      <Tip icon={Timer} title="Write in groups of six" body="Then check three words against your paper." />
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
