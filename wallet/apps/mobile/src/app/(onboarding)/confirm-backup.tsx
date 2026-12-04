import { router } from 'expo-router';
import { pickConfirmationIndices } from 'identity-core';
import { useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Field, Screen, TextButton, Title } from '@/components/ui';
import { setBackupConfirmed } from '@/platform/backupGate';
import { forgetBackupPhrase, heldBackupPhrase } from '@/platform/wallet';

export default function ConfirmBackup() {
  // Which words to ask for is not secret; Math.random is fine here.
  const [indices] = useState(() => pickConfirmationIndices(Math.random));
  const [answers, setAnswers] = useState(['', '', '']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const phrase = heldBackupPhrase();
      if (phrase === null) throw new Error('Your recovery phrase is not available. Close and reopen the app to continue.');
      const words = phrase.split(' ');
      const ok = indices.every((wi, k) => words[wi] === (answers[k] ?? '').trim().toLowerCase());
      if (!ok) {
        setError("Those words don't match your phrase. Check what you wrote down and try again.");
        return;
      }
      await setBackupConfirmed();
      forgetBackupPhrase();
      // Clear the onboarding stack so nothing holding the phrase sits under home.
      if (router.canDismiss()) router.dismissAll();
      router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check your phrase.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View className="gap-2">
        <Title>Check your phrase</Title>
        <Body tone="muted">Enter these words from your recovery phrase.</Body>
      </View>
      {indices.map((wi, k) => (
        <Field
          key={wi}
          label={`Word ${wi + 1}`}
          accessibilityLabel={`Word ${wi + 1}`}
          value={answers[k]}
          onChangeText={(v) => setAnswers((a) => a.map((x, j) => (j === k ? v : x)))}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect={false}
          spellCheck={false}
        />
      ))}
      {error !== null && <Body tone="error">{error}</Body>}
      <Button label="Confirm" onPress={confirm} busy={busy} disabled={answers.some((a) => a.trim() === '')} />
      <TextButton label="Show my phrase again" onPress={() => router.back()} disabled={busy} />
    </Screen>
  );
}
