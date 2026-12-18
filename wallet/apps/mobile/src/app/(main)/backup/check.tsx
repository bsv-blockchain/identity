import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { buildQuiz } from '@/backup/quiz';
import { dropWords, heldWords } from '@/backup/session';
import { ListChecks } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { setBackupConfirmed } from '@/platform/backupGate';
import { haptic } from '@/platform/haptics';
import { forgetBackupPhrase } from '@/platform/wallet';

/**
 * Three questions, "which is word #n?", each answered by picking one of three words. A wrong
 * pick says so and lets the user look at the paper again; three right ones confirm the backup.
 */
export default function Check() {
  // The words come from the reveal step in this flow. Without them (the app was restarted
  // mid-flow) there is nothing to check against: go back to the reveal.
  const [quiz] = useState(() => {
    const w = heldWords();
    return w === null ? null : buildQuiz(w);
  });
  const [step, setStep] = useState(0);
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const still = useReducedMotion();

  if (quiz === null) {
    return (
      <OnboardingStep
        icon={ListChecks}
        back="close"
        title="Show your words first"
        body="Your words aren't on screen any more. Show them again, then check them."
        primary={{ label: 'Show my words', onPress: () => router.replace('/backup/reveal') }}
      />
    );
  }

  const q = quiz[step]!;

  const pick = async (word: string) => {
    if (busy) return;
    if (word !== q.answer) {
      setWrong(word);
      void haptic.error();
      return;
    }
    setWrong(null);
    void haptic.select();
    if (step < quiz.length - 1) {
      setStep((s) => s + 1);
      return;
    }
    setBusy(true);
    try {
      await setBackupConfirmed();
      forgetBackupPhrase();
      dropWords();
      void haptic.success();
      router.replace('/backup/done');
    } finally {
      setBusy(false);
    }
  };

  return (
    <OnboardingStep
      icon={ListChecks}
      back="close"
      title="Check your words"
      body="Pick the right word from what you wrote down."
      secondary={{ label: 'Show my words again', onPress: () => router.back() }}
    >
      <View accessibilityLabel={`Question ${step + 1} of ${quiz.length}`} className="flex-row gap-1.5">
        {quiz.map((_, i) => (
          <View key={i} className={i < step ? 'h-1 flex-1 rounded-full bg-positive' : i === step ? 'h-1 flex-1 rounded-full bg-bolt' : 'h-1 flex-1 rounded-full bg-border'} />
        ))}
      </View>
      <Animated.View key={step} entering={still ? undefined : FadeIn.duration(220)} className="gap-3">
        <Text textBreakStrategy="balanced" accessibilityRole="header" className="font-heading text-title text-foreground">
          Which is word #{q.index + 1}?
        </Text>
        <View className="gap-2">
          {q.choices.map((c) => {
            const isWrong = wrong === c;
            return (
              <Pressable
                key={c}
                accessibilityRole="button"
                accessibilityLabel={c}
                onPress={() => void pick(c)}
                className={
                  isWrong
                    ? 'h-14 items-center justify-center rounded-2xl border border-destructive bg-destructive/10'
                    : 'h-14 items-center justify-center rounded-2xl border border-border bg-card active:bg-secondary'
                }
              >
                <Text textBreakStrategy="balanced" maxFontSizeMultiplier={1.5} className={isWrong ? 'text-headline font-semibold text-destructive' : 'text-headline font-semibold text-foreground'}>
                  {c}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {wrong !== null && (
          <Text textBreakStrategy="balanced" accessibilityLiveRegion="polite" className="text-footnote text-destructive">
            That&apos;s not word #{q.index + 1}. Check what you wrote down and try again.
          </Text>
        )}
      </Animated.View>
    </OnboardingStep>
  );
}
