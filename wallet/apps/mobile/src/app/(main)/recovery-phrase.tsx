import { WordTimeout } from '@/backup/WordTimeout';
import { useState } from 'react';
import { View } from 'react-native';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { unlockMessage } from '@/onboarding/restore';
import { PhraseWarning } from '@/components/PhraseWarning';
import { Body, Button, PhraseGrid, Screen, Title } from '@/components/ui';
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
    <Screen back>
        <View className="gap-2">
          <Title>Recovery phrase</Title>
          <Body tone="muted">These 24 words are your wallet key. Anyone who has them controls your DID. Keep them on paper, somewhere safe.</Body>
        </View>
        {error !== null && <Body tone="error">{error}</Body>}
        {words !== null && <PhraseGrid words={words} />}
        {words === null ? (
          <Button label="Unlock to show words" busy={busy} onPress={() => void show()} />
        ) : (
          <Button label="Hide words" onPress={() => setWords(null)} />
        )}
        {words && <WordTimeout hide={() => setWords(null)} />}
        <PhraseWarning />
    </Screen>
  );
}
