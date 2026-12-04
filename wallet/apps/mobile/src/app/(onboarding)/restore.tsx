import { router, useLocalSearchParams } from 'expo-router';
import { InvalidPhrase } from 'identity-core';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Body, Button, Field, Screen, TextButton, Title } from '@/components/ui';
import { normalizePhrase } from '@/onboarding/restore';
import { DifferentWallet, deleteWalletFromDevice, restoreWallet } from '@/platform/wallet';

/**
 * Restore the wallet from its 24-word recovery phrase: from "I already have a wallet" on the
 * create screen, or (reason=lost) when this phone's wallet key can't be unlocked any more. A
 * different wallet already on the phone is only replaced after the user confirms. The phrase is
 * kept in this screen's state only and never shown back in an error.
 */
export default function Restore() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const lost = reason === 'lost';
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(replace: boolean) {
    setBusy(true);
    setError(null);
    try {
      await restoreWallet(normalizePhrase(phrase), { replace });
      setPhrase('');
      router.replace('/');
    } catch (e) {
      if (e instanceof DifferentWallet) {
        Alert.alert(
          'Replace the wallet on this phone?',
          "This phone has a different wallet. Its certificates stay on this phone but won't show until you restore its phrase again.",
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Replace', style: 'destructive', onPress: () => void run(true) },
          ]
        );
      } else if (e instanceof InvalidPhrase) {
        setError('Check the words: one is misspelled or out of order.');
      } else {
        setError(e instanceof Error ? e.message : 'Could not restore your wallet.');
      }
    } finally {
      setBusy(false);
    }
  }

  function deleteInstead() {
    Alert.alert('Delete everything?', 'The wallet on this phone is removed. You can then create a new one or restore another phrase.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void deleteWalletFromDevice().then(
            () => router.replace('/(onboarding)/welcome'),
            (e: unknown) => setError(e instanceof Error ? e.message : 'Could not delete the wallet.')
          ),
      },
    ]);
  }

  return (
    <Screen back={!lost}>
      <View className="gap-2">
        <Title>Restore your wallet</Title>
        <Body tone="muted">
          {lost
            ? "Your wallet key can't be unlocked on this phone any more. Enter your recovery phrase to get it back."
            : 'Enter the 24 words of your recovery phrase, in order, separated by spaces.'}
        </Body>
      </View>
      <Field
        label="Recovery phrase"
        value={phrase}
        onChangeText={(v) => {
          setPhrase(v);
          setError(null);
        }}
        multiline
        numberOfLines={5}
        textAlignVertical="top"
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        spellCheck={false}
        importantForAutofill="no"
        style={{ minHeight: 120 }}
      />
      {error !== null && <Body tone="error">{error}</Body>}
      <Button label="Restore" onPress={() => void run(false)} busy={busy} disabled={phrase.trim() === ''} />
      {lost && <TextButton label="Delete everything instead" onPress={deleteInstead} disabled={busy} />}
    </Screen>
  );
}
