import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { Body, Button, Screen, Title, useTheme } from '@/components/ui';
import { heldBackupPhrase } from '@/platform/wallet';

export default function Backup() {
  const t = useTheme();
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
      <Title>Your recovery phrase</Title>
      <Body>Write these 24 words down, in order, on paper. Do not take a screenshot.</Body>
      <Body color={t.error}>If you lose this phone and this phrase, your DID can never be changed or revoked.</Body>
      {error !== null && <Body color={t.error}>{error}</Body>}
      {words !== null && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {words.map((w, i) => (
            <View
              key={i}
              style={{ width: '31%', backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, borderRadius: 8, padding: 8 }}
            >
              <Text style={{ fontFamily: 'Chillax', fontSize: 15, color: t.onSurface }}>
                <Text style={{ color: t.onSurfaceMuted }}>{i + 1}. </Text>
                {w}
              </Text>
            </View>
          ))}
        </View>
      )}
      <Button
        label="I've written it down"
        onPress={() => router.push('/(onboarding)/confirm-backup')}
        disabled={words === null}
      />
    </Screen>
  );
}
