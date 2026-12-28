import { router, useFocusEffect } from 'expo-router';
import { InvalidPhrase } from 'identity-core';
import { useCallback, useState } from 'react';
import { BackHandler, Keyboard, Text, View } from 'react-native';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { LifeBuoy, ShieldAlert, ShieldCheck } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { PhraseWarning } from '@/components/PhraseWarning';
import { Body, Field } from '@/components/ui';
import { maskKey } from '@/settings/content';
import { haptic } from '@/platform/haptics';
import { compareWallet, normalizePhrase, phraseErrorCopy, unlockMessage } from '@/onboarding/restore';
import {
  backupReference, recoveryIdentity, replacementEnabled, restoreReference,
  restoreWallet, resumeRecovery, type Reference,
} from '@/platform/wallet';
import { RecoveryPending } from '@/platform/recoveryJournal';

type Preview = { key: string; expected: Reference };
function home() {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/');
}

function Identity({ label, identity }: { label: string; identity: string }) {
  return (
    <View className="gap-1 rounded-2xl bg-card p-4">
      <Text className="text-footnote text-muted-foreground">{label}</Text>
      <Text className="text-title font-semibold text-foreground">{maskKey(identity)}</Text>
    </View>
  );
}

// Mode comes exclusively from the screen component. URL parameters cannot
// turn a backup check into a request to provision a wallet.
export function PhraseEntry({ checkOnly }: { checkOnly: boolean }) {
  const [reference, setReference] = useState<string>();
  const [phrase, setPhrase] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [confirm, setConfirm] = useState(false);
  const [finished, setFinished] = useState(false);
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const normalized = normalizePhrase(phrase);
  const count = normalized ? normalized.split(' ').length : 0;
  const result = preview && compareWallet(preview.key, preview.expected.identity);
  const clear = () => {
    setPhrase('');
    setPreview(undefined);
    setConfirm(false);
    setError(undefined);
  };
  const session = usePrivateScreen(() => {
    clear();
    setReference(undefined);
  });

  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy || pending) return true;
      if (finished) home();
      else if (preview) clear();
      else return false;
      return true;
    });
    return () => sub.remove();
  }, [busy, pending, finished, preview]));

  async function attempt(action: (active: () => boolean) => Promise<void>) {
    if (busy) return;
    Keyboard.dismiss();
    setBusy(true);
    setError(undefined);
    const active = session();
    try {
      await action(active);
    } catch (e) {
      if (!checkOnly && e instanceof RecoveryPending) {
        clear();
        setPending(true);
      } else if (active()) {
        void haptic.error();
        setError(e instanceof InvalidPhrase ? phraseErrorCopy(normalized) : unlockMessage(e));
      }
    } finally {
      setBusy(false);
    }
  }

  function check() {
    void attempt(async active => {
      const key = recoveryIdentity(normalized);
      const expected = checkOnly ? { identity: reference!, generation: null } : await restoreReference();
      if (!active()) return;
      if (checkOnly || expected.identity === 'unknown') setPhrase('');
      setPreview({ key, expected });
    });
  }

  function restore() {
    if (!preview || checkOnly || (result === 'different' && !confirm)) return;
    void attempt(async active => {
      await restoreWallet(normalized, { replace: confirm, expected: preview.expected, active });
      clear();
      setFinished(true);
      void haptic.success();
    });
  }

  const failure = error && <Body tone="error">{error}</Body>;
  if (pending) return (
    <OnboardingStep icon={LifeBuoy} back={false} title="Check interrupted setup"
      body="We’ll check which wallet is ready. Keep Assert installed and your backup safe."
      primary={{ label: 'Check saved wallet', busy, onPress: () => void attempt(async () => {
        await resumeRecovery();
        home();
      }) }}>
      {failure}
    </OnboardingStep>
  );

  if (finished) return (
    <OnboardingStep icon={ShieldCheck} back={false} title="Wallet key ready"
      body="Certificates and digital ID records on another phone stay there. Ask each issuer about replacements."
      primary={{ label: 'Open my wallet', onPress: home }}>
      <Body tone="muted">Other copies of your key still work. If a device is missing, lock it remotely and contact each service.</Body>
    </OnboardingStep>
  );

  if (checkOnly && !reference) return (
    <OnboardingStep icon={ShieldCheck} back={!busy} title="Check my backup"
      body="Unlock this wallet, then enter the 24 words you saved. Assert compares them on this phone. Your wallet and backup status stay unchanged."
      primary={{ label: 'Unlock to check', busy, onPress: () => void attempt(async active => {
        const key = await backupReference();
        if (active()) setReference(key);
      }) }}
      secondary={{ label: 'I can’t unlock my wallet', disabled: busy, onPress: () => router.push('/(onboarding)/unlock-help') }}>
      {failure}
    </OnboardingStep>
  );

  if (preview && checkOnly) {
    const match = result === 'match';
    return (
      <OnboardingStep icon={match ? ShieldCheck : ShieldAlert} back={false}
        title={match ? 'Your backup matches' : 'These words open a different wallet'}
        body={match ? 'These words recover this wallet key. Keep them private and offline. Certificates and digital ID records are stored separately.'
          : 'These are valid words, but they don’t recover this wallet. Keep both backups and check which one belongs to this phone.'}
        primary={{ label: match ? 'Done' : 'Check another backup', onPress: match ? () => router.back() : clear }}
        secondary={match ? undefined : { label: 'Done', onPress: () => router.back() }}>
        <Body tone="muted">Your wallet and backup status haven’t changed.</Body>
      </OnboardingStep>
    );
  }

  if (preview && (result === 'different' || result === 'unknown')) {
    const current = preview.expected.identity;
    const canSwitch = result === 'different' && replacementEnabled();
    return (
      <OnboardingStep icon={ShieldAlert} back={false}
        title={confirm ? 'Replace this wallet?' : result === 'unknown' ? 'Can’t verify this phone’s wallet' : 'These words open a different wallet'}
        body={confirm ? 'You’ll lose access here to the current wallet. Its photo, digital ID record and pending payment details will be removed. Its encrypted database stays here. You’ll need its own words to open it again.'
          : 'Keep this wallet on your phone. Check that you picked the right backup, or restore these words on another trusted phone.'}
        primary={{ label: confirm ? 'Keep current wallet' : 'Try other words', onPress: clear, disabled: busy }}
        secondary={canSwitch ? { label: confirm ? 'I saved the old words. Replace wallet' : 'Review replacement',
          tone: 'destructive', disabled: busy, onPress: confirm ? restore : () => setConfirm(true) } : undefined}>
        {current && current !== 'unknown' && <Identity label="On this phone" identity={current} />}
        <Identity label="From these words" identity={preview.key} />
        {failure}
      </OnboardingStep>
    );
  }

  if (preview) return (
    <OnboardingStep icon={ShieldCheck} back={false}
      title={result === 'match' ? 'These words match' : 'Check your wallet'}
      body={result === 'match' ? 'We’ll check your saved key. If it can’t be read, we’ll use your words to restore the same key.'
        : 'Valid words can open the wrong wallet. This phone has no key to compare. If possible, compare these characters with Settings → Move to a new phone on your old phone.'}
      primary={{ label: result === 'match' ? 'Open this wallet' : 'Restore wallet key', onPress: restore, busy }}
      secondary={{ label: 'Edit my words', disabled: busy, onPress: () => { setPreview(undefined); setError(undefined); } }}>
      <Identity label="Identity key" identity={preview.key} />
      <Body tone="muted">Your words restore the key. Certificates and digital ID records won’t transfer from another phone.</Body>
      {failure}
    </OnboardingStep>
  );

  return (
    <OnboardingStep icon={LifeBuoy} back={!busy} title={checkOnly ? 'Check my backup' : 'Restore your wallet'}
      body="Enter your 24 words in order, separated by spaces. Find a private place first."
      primary={{ label: 'Check my words', onPress: check, busy, disabled: count !== 24 }}>
      <Field label={'Recovery phrase · ' + count + ' of 24 words'} accessibilityLabel="Recovery phrase"
        value={phrase} editable={!busy} onChangeText={v => { setPhrase(v); setError(undefined); }}
        multiline numberOfLines={5} textAlignVertical="top" autoCapitalize="none" autoComplete="off"
        autoCorrect={false} spellCheck={false} importantForAutofill="no" contextMenuHidden style={{ minHeight: 120 }} />
      {count > 24 && <Body tone="error">{phraseErrorCopy(normalized)}</Body>}
      {failure}
      <PhraseWarning restoring />
    </OnboardingStep>
  );
}
