import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { PhraseActions } from '@/components/PhraseActions';
import { StatusCard } from '@/components/StatusCard';
import { Body, Button, PhraseGrid, Screen, Title } from '@/components/ui';
import { heldBackupPhrase } from '@/platform/wallet';

export default function Backup() {
  const [words, setWords] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Hold the words only while this screen is focused; drop them on blur and unmount.
  // Only the in-memory onboarding copy is shown, so refocusing (e.g. while the
  // stack is cleared after confirmation) never triggers an unlock prompt.
  useFocusEffect(
    useCallback(() => {
      const p = heldBackupPhrase();
      if (p === null) setError('Your recovery phrase is not available. Close and reopen the app to continue.');
      else setWords(p.split(' '));
      return () => setWords(null);
    }, []),
  );

  return (
    <Screen>
      <View className="gap-2">
        <Title>Your recovery phrase</Title>
        <Body tone="muted">Write these 24 words down, in order, on paper. Do not take a screenshot.</Body>
      </View>
      <StatusCard
        status="warning"
        title="Keep this phrase safe"
        text="If you lose this phone and this phrase, your DID can never be changed or revoked."
      />
      {error !== null && <StatusCard status="fail" title="Phrase not available" text={error} />}
      {words !== null && <PhraseGrid words={words} />}
      {words !== null && <PhraseActions phrase={words.join(' ')} />}
      <Button
        label="I've written it down"
        onPress={() => router.push('/(onboarding)/confirm-backup')}
        disabled={words === null}
      />
    </Screen>
  );
}
