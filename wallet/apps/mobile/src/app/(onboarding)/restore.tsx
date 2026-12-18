import { router, useLocalSearchParams } from 'expo-router';
import { InvalidPhrase } from 'identity-core';
import { useState } from 'react';
import { Alert } from 'react-native';
import { LifeBuoy } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { PhraseWarning } from '@/components/PhraseWarning';
import { toast } from '@/components/Toast';
import { haptic } from '@/platform/haptics';
import { Body, Field } from '@/components/ui';
import { normalizePhrase, phraseErrorCopy, replaceCopy } from '@/onboarding/restore';
import { DifferentWallet, deleteWalletFromDevice, restoreWallet } from '@/platform/wallet';

/**
 * Restore the wallet from its 24-word recovery phrase: from "I already have a wallet" on the
 * create screen, or (reason=lost, or nocheck when the phone can't run the key's check) when this
 * phone's wallet key can't be unlocked. A
 * different wallet already on the phone is only replaced after the user confirms. The phrase is
 * kept in this screen's state only and never shown back in an error.
 */
export default function Restore() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const lost = reason === 'lost' || reason === 'nocheck';
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(replace: boolean) {
    setBusy(true);
    setError(null);
    try {
      await restoreWallet(normalizePhrase(phrase), { replace });
      setPhrase('');
      void haptic.success();
      toast('Wallet restored');
      router.replace('/');
    } catch (e) {
      if (e instanceof DifferentWallet) {
        Alert.alert(
          'Replace the wallet on this phone?',
          replaceCopy(e.unknown),
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Replace', style: 'destructive', onPress: () => void run(true) },
          ]
        );
      } else if (e instanceof InvalidPhrase) {
        setError(phraseErrorCopy(normalizePhrase(phrase)));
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
    <OnboardingStep
      icon={LifeBuoy}
      back={!lost}
      title="Restore your wallet"
      body={
        reason === 'nocheck'
          ? "This phone can't check your fingerprint, so your wallet key can't be unlocked. Add a fingerprint in Settings and reopen the app, or enter your recovery phrase."
          : lost
            ? "Your wallet key can't be unlocked on this phone any more. Enter your recovery phrase to get it back."
            : 'Enter the 24 words of your recovery phrase, in order, separated by spaces.'
      }
      primary={{ label: 'Restore', onPress: () => void run(false), busy, disabled: phrase.trim() === '' }}
      secondary={lost ? { label: 'Delete everything instead', onPress: deleteInstead, disabled: busy, tone: 'destructive' } : undefined}
    >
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
      <PhraseWarning restoring />
    </OnboardingStep>
  );
}
