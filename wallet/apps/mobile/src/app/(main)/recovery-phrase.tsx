import { WordTimeout } from '@/backup/WordTimeout';
import { useState } from 'react';
import { OnboardingStep } from '@/components/OnboardingStep';
import { KeyRound } from '@/components/icons';
import { Illustration } from '@/components/welcome/slides';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { unlockMessage } from '@/onboarding/restore';
import { PhraseWarning } from '@/components/PhraseWarning';
import { Body, PhraseGrid } from '@/components/ui';
import { revealBackupPhrase } from '@/platform/wallet';

/**
 * Settings > Recovery phrase. Unlocks with the device check, shows the 24 words, and drops them
 * on blur and unmount. The (main) layout covers this screen in the app switcher.
 */
export default function RecoveryPhrase() {
  const [words, setWords] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const session = usePrivateScreen(() => setWords(null));

  async function show() {
    const active = session();
    setBusy(true);
    setError(null);
    try {
      const phrase = await revealBackupPhrase();
      if (active()) setWords(phrase.split(' '));
    } catch (e) {
      if (active()) setError(unlockMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <OnboardingStep icon={KeyRound} art={!words && <Illustration scene="key" compact />}
      title={words ? 'Your 24 words' : 'Recovery phrase'}
      body={words ? 'Keep these words private. Write them down in order.' : 'Anyone with these words can use your wallet. Make sure no one can see your screen.'}
      primary={words ? { label: 'Hide words', onPress: () => setWords(null) }
        : { label: 'Unlock to show words', busy, onPress: () => void show() }}>
      {error && <Body tone="error">{error}</Body>}
      {words && <PhraseGrid words={words} />}
      {words && <WordTimeout hide={() => setWords(null)} />}
      <PhraseWarning />
    </OnboardingStep>
  );
}
