import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { InvalidPhrase } from 'identity-core';
import { useCallback, useState } from 'react';
import { Alert, BackHandler, Keyboard, Text, View } from 'react-native';
import { LifeBuoy, ShieldCheck } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { PhraseWarning } from '@/components/PhraseWarning';
import { maskKey } from '@/settings/content';
import { haptic } from '@/platform/haptics';
import { Body, Field } from '@/components/ui';
import { normalizePhrase, phraseErrorCopy, replaceCopy } from '@/onboarding/restore';
import { DifferentWallet, deleteWalletFromDevice, recoveryIdentity, restoreWallet } from '@/platform/wallet';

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

  const [key, setKey] = useState<string>();
  const [finished, setFinished] = useState(false);
  const normalized = normalizePhrase(phrase);
  const count = normalized ? normalized.split(' ').length : 0;

  function openHome() {
    if (router.canDismiss()) router.dismissAll();
    router.replace('/');
  }

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (busy) return true;
        if (finished) openHome();
        else if (key) {
          setKey(undefined);
          setError(null);
        } else return false;
        return true;
      });
      return () => sub.remove();
    }, [busy, finished, key])
  );

  function preview() {
    Keyboard.dismiss();
    try {
      setKey(maskKey(recoveryIdentity(normalized)));
      setError(null);
    } catch (e) {
      void haptic.error();
      setError(e instanceof InvalidPhrase ? phraseErrorCopy(normalized) : 'Couldn’t check your words. Please try again.');
    }
  }

  async function run(replace: boolean) {
    setBusy(true);
    setError(null);
    try {
      await restoreWallet(normalizePhrase(phrase), { replace });
      setPhrase('');
      void haptic.success();
      setFinished(true);
    } catch (e) {
      if (e instanceof DifferentWallet) {
        Alert.alert('Replace the wallet on this phone?', replaceCopy(e.unknown), [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Replace', style: 'destructive', onPress: () => void run(true) },
        ]);
      } else if (e instanceof InvalidPhrase) {
        setError(phraseErrorCopy(normalizePhrase(phrase)));
      } else {
        setError('Couldn’t finish restoring. Check the screen lock on this phone and try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  function deleteInstead() {
    Alert.alert(
      'Delete everything?',
      'The wallet on this phone is removed. You can then create a new one or restore another phrase.',
      [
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
      ]
    );
  }

  if (finished)
    return (
      <OnboardingStep
        icon={ShieldCheck}
        back={false}
        title="Wallet key restored"
        body="Certificates on another phone stay there. Check with your issuer about replacements. Restoring your key doesn’t disable your old phone."
        primary={{ label: 'Open my wallet', onPress: openHome }}
      >
        <Body tone="muted">If your phone was stolen, lock it remotely and contact each issuer and service to stop access.</Body>
      </OnboardingStep>
    );

  if (key)
    return (
      <OnboardingStep
        icon={ShieldCheck}
        back={false}
        title="Check your wallet"
        body="If you still have your old phone, compare these characters with Settings → Move to a new phone. Stop if they don’t match."
        primary={{ label: 'Restore wallet key', onPress: () => void run(false), busy }}
        secondary={{
          label: 'Edit my words',
          disabled: busy,
          onPress: () => {
            setKey(undefined);
            setError(null);
          },
        }}
      >
        <View className="gap-1 rounded-2xl bg-card p-5">
          <Text className="text-footnote text-muted-foreground">Identity key</Text>
          <Text className="text-title font-semibold text-foreground">{key}</Text>
        </View>
        <Body tone="muted">
          Your words restore the key. Certificates and digital ID records won’t transfer from another phone.
        </Body>
        {error && <Body tone="error">{error}</Body>}
      </OnboardingStep>
    );

  return (
    <OnboardingStep
      icon={LifeBuoy}
      back={!lost}
      title="Restore your wallet"
      body={
        reason === 'nocheck'
          ? "This phone can't check your fingerprint, so your wallet key can't be unlocked. Add a fingerprint in Settings and reopen the app, or enter your recovery phrase."
          : lost
            ? "Your wallet key can't be unlocked on this phone any more. Enter the 24 words in order to get it back."
            : 'Enter the 24 words of your recovery phrase, in order, separated by spaces.'
      }
      primary={{ label: 'Check my words', onPress: preview, disabled: count !== 24 }}
      secondary={
        lost ? { label: 'Delete everything instead', onPress: deleteInstead, disabled: busy, tone: 'destructive' } : undefined
      }
    >
      <Field
        label={`Recovery phrase · ${count} of 24 words`}
        accessibilityLabel="Recovery phrase"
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
      {count > 24 && <Body tone="error">{phraseErrorCopy(normalized)}</Body>}
      {error !== null && <Body tone="error">{error}</Body>}
      <PhraseWarning restoring />
    </OnboardingStep>
  );
}
