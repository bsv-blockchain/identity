import { WordTimeout } from '@/backup/WordTimeout';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { unlockMessage } from '@/onboarding/restore';
import { holdWords, heldWords } from '@/backup/session';
import { Fingerprint, PenLine } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { PhraseWarning } from '@/components/PhraseWarning';
import { usePalette } from '@/components/welcome/motion';
import { haptic } from '@/platform/haptics';
import { revealBackupPhrase } from '@/platform/wallet';

/** Six words to a page: four pages, each short enough to copy without losing your place. */
const PAGE = 6;
const PAGES = 4;
/** How long to hold before the words show: long enough not to happen by accident. */
const HOLD_MS = 900;

/**
 * The words, six at a time. They are not on screen until the user presses and holds, so they do
 * not appear by surprise with someone looking; until then, grey bars stand in for them (no real
 * word is rendered). The phone's own check (fingerprint, face or PIN) runs before they show.
 */
export default function Reveal() {
  const [words, setWords] = useState<string[] | null>(heldWords);
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Drop the words from this screen when it loses focus; the session copy stays for the check.
  useFocusEffect(
    useCallback(() => {
      setWords(heldWords());
      return () => setWords(null);
    }, []),
  );

  const session = usePrivateScreen(() => {
    setWords(null);
    setPage(0);
  });

  const reveal = async () => {
    const active = session();
    setBusy(true);
    setError(null);
    try {
      const w = (await revealBackupPhrase()).split(' ');
      if (!active()) return;
      holdWords(w);
      setWords(w);
      void haptic.hold();
    } catch (e) {
      if (active()) setError(unlockMessage(e));
      void haptic.error();
    } finally {
      setBusy(false);
    }
  };

  const last = page === PAGES - 1;
  const shown = words?.slice(page * PAGE, page * PAGE + PAGE) ?? null;

  return (
    <OnboardingStep
      icon={PenLine}
      back="close"
      title="Write down your words"
      body={`Words ${page * PAGE + 1} to ${page * PAGE + PAGE} of 24. Write them in this order.`}
      primary={{
        label: last ? "I've written them all down" : 'Next six words',
        disabled: words === null,
        onPress: () => (last ? router.push('/backup/check') : setPage((p) => p + 1)),
      }}
      secondary={page > 0 ? { label: 'Previous words', onPress: () => setPage((p) => p - 1) } : undefined}
    >
      <Progress page={page} />
      <View className="gap-2">
        {Array.from({ length: PAGE / 2 }, (_, r) => (
          <View key={r} className="flex-row gap-2">
            {[0, 1].map((c) => {
              const i = r * 2 + c;
              const n = page * PAGE + i + 1;
              return (
                <View key={c} className="h-14 flex-1 flex-row items-center gap-2 rounded-xl border border-border bg-card px-3">
                  <Text textBreakStrategy="balanced" maxFontSizeMultiplier={1.3} className="w-6 text-footnote font-medium text-muted-foreground">
                    {n}
                  </Text>
                  {shown !== null ? (
                    <Text textBreakStrategy="balanced" maxFontSizeMultiplier={1.5} selectable={false} className="text-headline font-semibold text-foreground">
                      {shown[i]}
                    </Text>
                  ) : (
                    <View className="h-3 flex-1 rounded-full bg-secondary" style={{ maxWidth: 60 + ((n * 23) % 40) }} />
                  )}
                </View>
              );
            })}
          </View>
        ))}
      </View>
      {words === null && <HoldToReveal onDone={reveal} busy={busy} />}
      {words && <WordTimeout key={page} hide={() => { setWords(null); setPage(0); }} />}
      <PhraseWarning />
      {error !== null && <Text textBreakStrategy="balanced" className="text-footnote text-destructive">{error}</Text>}
    </OnboardingStep>
  );
}

function Progress({ page }: { page: number }) {
  return (
    <View accessibilityLabel={`Page ${page + 1} of ${PAGES}`} className="flex-row gap-1.5">
      {Array.from({ length: PAGES }, (_, i) => (
        <View key={i} className={i <= page ? 'h-1 flex-1 rounded-full bg-bolt' : 'h-1 flex-1 rounded-full bg-border'} />
      ))}
    </View>
  );
}

/** Press and hold: a bar fills while held; letting go early resets it. */
function HoldToReveal({ onDone, busy }: { onDone: () => void; busy: boolean }) {
  const fill = useSharedValue(0);
  const { bolt } = usePalette();
  const style = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Hold to show your words"
      accessibilityHint="Shows the words of your recovery phrase"
      // Screen readers cannot hold: a double tap reveals.
      onAccessibilityTap={onDone}
      disabled={busy}
      delayLongPress={HOLD_MS}
      onPressIn={() => {
        void haptic.tap();
        fill.value = withTiming(1, { duration: HOLD_MS });
      }}
      onPressOut={() => {
        cancelAnimation(fill);
        fill.value = withTiming(0, { duration: 180 });
      }}
      onLongPress={onDone}
      className="h-14 flex-row items-center justify-center gap-2 rounded-2xl border border-border bg-card"
    >
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: bolt, opacity: 0.16, borderRadius: 15 }, style]} />
      <Fingerprint className="text-bolt" size={18} />
      <Text textBreakStrategy="balanced" className="text-body font-semibold text-foreground">{busy ? 'Checking it’s you…' : 'Hold to show your words'}</Text>
    </Pressable>
  );
}
