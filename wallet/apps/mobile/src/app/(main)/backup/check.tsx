import { WordTimeout } from '@/backup/WordTimeout';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { START, answer, buildQuiz, type CheckState } from '@/backup/quiz';
import { dropWords, pendingQuiz } from '@/backup/session';
import { ListChecks } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { confirmBackupQuiz, revealBackupPhrase } from '@/platform/wallet';
import { unlockMessage } from '@/onboarding/restore';
import { haptic } from '@/platform/haptics';
import { usePrivateScreen } from '@/backup/usePrivateScreen';

/**
 * Three questions, "which is word #n?", each answered by picking one of three words. A wrong
 * pick ends the attempt (quiz.ts, `answer`): the choices lock, and the user either looks at the
 * words again or starts a new check, with other positions and decoys. Three right ones in a row
 * confirm the backup.
 */
export default function Check() {
  const [quiz, setQuiz] = useState(pendingQuiz);
  const [error, setError] = useState<string>();
  useEffect(() => { dropWords(); }, []);
  const [state, setState] = useState<CheckState>(START);
  const [busy, setBusy] = useState(false);
  const still = useReducedMotion();
  const revision = useRef(0);
  const expire = () => {
    revision.current++;
    setQuiz(null);
  };
  const session = usePrivateScreen(expire);
  const request = () => {
    const current = revision.current;
    const focused = session();
    return () => focused() && current === revision.current;
  };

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

  const { step, wrong } = state;
  const failed = state.status === 'failed';
  const q = quiz[step]!;

  /** A new check: other positions, other decoys, from the first question. */
  const retry = async () => {
    const active = request();
    setBusy(true);
    setError(undefined);
    try {
      const phrase = await revealBackupPhrase();
      if (active()) {
        setQuiz(buildQuiz(phrase.split(' ')));
        setState(START);
      }
    } catch (e) {
      if (active()) setError(unlockMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const active = request();
    setBusy(true);
    setError(undefined);
    try {
      await confirmBackupQuiz(active);
      if (active()) {
        void haptic.success();
        router.replace('/backup/done');
      }
    } catch {
      if (active()) setError('We couldn’t save the quiz result. Try again before continuing.');
    } finally {
      setBusy(false);
    }
  };

  const pick = async (word: string) => {
    if (busy || failed) return;
    const next = answer(quiz, state, word);
    setState(next);
    if (next.status === 'failed') {
      void haptic.error();
      return;
    }
    void haptic.select();
    if (next.status !== 'passed') return;
    await save();
  };

  return (
    <OnboardingStep
      icon={ListChecks}
      back="close"
      title="Check your words"
      body="Pick the right word from what you wrote down."
      primary={failed ? { label: 'Try a new check', busy, onPress: () => void retry() }
        : state.status === 'passed' ? { label: 'Save quiz result', busy, onPress: () => void save() } : undefined}
      secondary={{ label: 'Show my words again', onPress: () => router.back() }}
    >
      <View accessibilityLabel={`Question ${step + 1} of ${quiz.length}`} className="flex-row gap-1.5">
        {quiz.map((_, i) => (
          <View key={i} className={i < step ? 'h-1 flex-1 rounded-full bg-positive' : i === step ? 'h-1 flex-1 rounded-full bg-bolt' : 'h-1 flex-1 rounded-full bg-border'} />
        ))}
      </View>
      {error && <Text accessibilityRole="alert" className="text-body text-destructive">{error}</Text>}
      <WordTimeout key={step} hide={expire} />
      <Animated.View key={`${step}-${q.index}`} entering={still ? undefined : FadeIn.duration(220)} className="gap-3">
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
                accessibilityState={{ disabled: busy || state.status !== 'asking' }}
                disabled={busy || state.status !== 'asking'}
                onPress={() => void pick(c)}
                className={
                  isWrong
                    ? 'h-14 items-center justify-center rounded-2xl border border-destructive bg-destructive/10'
                    : failed
                      ? 'h-14 items-center justify-center rounded-2xl border border-border bg-card opacity-50'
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
            That&apos;s not word #{q.index + 1}. Check what you wrote down, then try a new check with other words.
          </Text>
        )}
      </Animated.View>
    </OnboardingStep>
  );
}
