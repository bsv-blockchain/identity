import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { PhraseActions } from '@/components/PhraseActions';
import { PhraseWarning } from '@/components/PhraseWarning';
import { Body, PhraseGrid, Screen, Title } from '@/components/ui';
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
    <Screen back>
        <View className="gap-2">
          <Title>Recovery phrase</Title>
          <Body tone="muted">These 24 words are your wallet key. Anyone who has them controls your DID. Keep them on paper, somewhere safe.</Body>
        </View>
        {error !== null && <Body tone="error">{error}</Body>}
        {words !== null && <PhraseGrid words={words} />}
        {words !== null && <PhraseActions phrase={words.join(' ')} />}
        <PhraseWarning />
    </Screen>
  );
}
