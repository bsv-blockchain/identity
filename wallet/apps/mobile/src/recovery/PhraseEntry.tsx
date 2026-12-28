import { WordTimeout } from '@/backup/WordTimeout';
import { router, useFocusEffect } from 'expo-router';
import { InvalidPhrase } from 'identity-core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Text, View } from 'react-native';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { LifeBuoy, ShieldAlert, ShieldCheck } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { PhraseWarning } from '@/components/PhraseWarning';
import { Body, Field, Button, TextButton } from '@/components/ui';
import { maskKey } from '@/settings/content';
import { haptic } from '@/platform/haptics';
import { DEGRADED_COPY, compareWallet, normalizePhrase, phraseErrorCopy, unlockMessage } from '@/onboarding/restore';
import {
  backupReference, recoveryIdentity, replacementEnabled, restoreReference,
  restoreWallet, resumeRecovery, type Reference,
} from '@/platform/wallet';
import { chain } from '@/config';
import { ConsentRequired } from '@/platform/keyVault';
import { compareCode } from './comparison';
import { PracticeScanner } from './PracticeVisuals';
import { RecoveryPending } from '@/platform/recoveryJournal';

import type { FileSummary } from './identityFile';

type Preview = { key: string; expected: Reference; file?: FileSummary };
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
export function PhraseEntry({ checkOnly, identityFile }: { checkOnly: boolean; identityFile?: string }) {
  const [reference, setReference] = useState<string>();
  const [phrase, setPhrase] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [comparison, setComparison] = useState<ReturnType<typeof compareCode>>();
  const [scanning, setScanning] = useState(false);
  const [manual, setManual] = useState(false);
  const [review, setReview] = useState(false);
  const [consent, setConsent] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [finished, setFinished] = useState(false);
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), 15_000);
    return () => clearTimeout(timer);
  }, [busy]);
  const [error, setError] = useState<string>();
  const normalized = normalizePhrase(phrase);
  const count = normalized ? normalized.split(' ').length : 0;
  const result = preview && compareWallet(preview.key, preview.expected.identity);
  const revision = useRef(0);
  const publishing = useRef(false);
  const deadline = useRef(0);
  const [expires, setExpires] = useState(0);
  const extend = () => { deadline.current = Date.now() + 120_000; setExpires(deadline.current); };
  const clear = () => {
    revision.current++;
    deadline.current = 0;
    setBusy(publishing.current);
    if (publishing.current) setPending(true);
    setPhrase('');
    setPreview(undefined);
    setConfirm(false);
    setComparison(undefined);
    setScanning(false);
    setManual(false);
    setReview(false);
    setConsent(false);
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
    setSlow(false);
    setHelp(false);
    setBusy(true);
    setError(undefined);
    const current = session();
    const request = revision.current;
    const active = () => current() && revision.current === request && (!deadline.current || Date.now() < deadline.current);
    try {
      if (active()) await action(active);
    } catch (e) {
      if (e instanceof ConsentRequired && active()) {
        setConsent(true);
      } else if (!checkOnly && e instanceof RecoveryPending && revision.current === request) {
        clear();
        setPending(true);
      } else if (active()) {
        void haptic.error();
        if (!preview) setPhrase('');
        if (e instanceof Error && e.name === 'IdentityFileError') {
          setError('These words couldn’t open this file. Check the wallet, original file and network. Nothing changed.');
        } else if (e instanceof Error && e.name === 'FileMismatch' && 'lastOwner' in e && typeof e.lastOwner === 'string') {
          setError(`These words don’t match the last wallet used here (${maskKey(e.lastOwner)}). Check its backup. Your files haven’t changed.`);
        } else setError(e instanceof InvalidPhrase ? phraseErrorCopy(normalized) : unlockMessage(e));
      }
    } finally {
      if (revision.current === request) setBusy(false);
    }
  }

  function check() {
    void attempt(async active => {
      const key = recoveryIdentity(normalized);
      const file = identityFile && !checkOnly
        ? await (await import('../platform/identityBackup')).checkFileWords(identityFile, normalized) : undefined;
      if (!active()) return;
      const expected = checkOnly ? { identity: reference!, generation: null } : await restoreReference(normalized);
      if (!active()) return;
      if (checkOnly || expected.identity === 'unknown') setPhrase('');
      setPreview({ key, expected, file });
    });
  }

  function restore(allowDegraded = false) {
    if (!preview || checkOnly || (result === 'different' && !confirm)) return;
    if (result === 'unverified' && (comparison === 'different' || comparison === 'network' ||
        (!review && (!preview.file || !!comparison) && comparison !== 'match'))) return;
    void attempt(async active => {
      publishing.current = true;
      try {
        await restoreWallet(normalized, { replace: confirm, file: preview.file, expected: preview.expected, active, allowDegraded });
      } finally {
        publishing.current = false;
        if (!active()) {
          clear();
          setPending(true);
        }
      }
      if (!active()) return;
      clear();
      setFinished(true);
      void haptic.success();
    });
  }

  const expire = () => {
    clear();
    setReference(undefined);
    setError('Your entry expired. Enter your words again when you’re ready.');
  };
  const timeout = phrase.length > 0 && <WordTimeout hide={expire} deadline={expires} onExtend={extend} />;
  const failure = <>
    {error && <Body tone="error">{error}</Body>}
    {busy && (slow || pending) && <>
      <TextButton label={help ? 'Hide help' : 'Taking too long?'} onPress={() => setHelp(v => !v)} />
      {help && <Body tone="muted">Finish any phone unlock prompt. If nothing changes, close and reopen Assert to check saved progress. Keep the app installed and your backup safe. Don’t start a second restore.</Body>}
    </>}
  </>;
  if (consent && preview) return (
    <OnboardingStep icon={ShieldAlert} back={false} title="Screen lock protection only"
      body={DEGRADED_COPY}
      primary={{ label: 'Use screen lock', busy, onPress: () => restore(true) }}
      secondary={{ label: 'Cancel', disabled: busy, onPress: clear }}>
      <Body tone="muted">For stronger protection, enroll a supported fingerprint or use another trusted phone.</Body>
      {timeout}
      {failure}
    </OnboardingStep>
  );

  if (pending) return (
    <OnboardingStep icon={LifeBuoy} back={false} title={busy ? 'Finishing your wallet check' : 'Check interrupted setup'}
      body={busy ? 'Your entry has been cleared. The phone is still checking saved progress.' : 'We’ll check which wallet is ready. Keep Assert installed and your backup safe.'}
      primary={{ label: 'Check saved wallet', busy, onPress: () => void attempt(async () => {
        await resumeRecovery();
        home();
      }) }}
      secondary={{ label: 'Repair with matching words', disabled: busy, onPress: () => setPending(false) }}>
      {!busy && <TextButton label="Review setup options" onPress={home} />}
      {failure}
    </OnboardingStep>
  );

  if (finished) return (
    <OnboardingStep icon={ShieldCheck} back={false} title="Wallet storage opened"
      body="Your key works on this phone. Keep your old phone until you finish these checks."
      primary={{ label: identityFile ? 'Review identity file' : 'Check recovery progress', onPress: async () => {
        if (identityFile) {
          (await import('./filePicker')).offerFile(identityFile);
          if (router.canDismiss()) router.dismissAll();
          router.replace('/identity-file');
        } else {
          if (router.canDismiss()) router.dismissAll();
          router.replace('/recovery-progress');
        }
      } }}
      secondary={{ label: 'Open my wallet', onPress: home }}>
      {identityFile && <Body>Your file is checked. Review and add its records next.</Body>}
      <Body>1. Check your digital ID and certificates. Ask the issuer about anything missing.</Body>
      <Body>2. Check access to each service. Other copies of your key still work. Lock a lost phone remotely.</Body>
      <Body>3. Check your written backup in Settings. Practice contacts can’t restore your key.</Body>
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
      {timeout}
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
    const canSwitch = result === 'different' && !preview.expected.repair && replacementEnabled();
    return (
      <OnboardingStep icon={ShieldAlert} back={false}
        title={confirm ? 'Replace this wallet?' : result === 'unknown' ? 'Can’t verify this phone’s wallet' : 'These words open a different wallet'}
        body={confirm ? 'You’ll lose access here to the current wallet. Its photo, digital ID record and pending payment details will be removed. Its encrypted database stays here. You’ll need its own words to open it again.'
          : 'Keep this wallet on your phone. Check that you picked the right backup, or restore these words on another trusted phone.'}
        primary={{ label: confirm ? 'Keep current wallet' : 'Try other words', onPress: clear, disabled: busy }}
        secondary={canSwitch ? { label: confirm ? 'I saved the old words. Replace wallet' : 'Review replacement',
          tone: 'destructive', disabled: busy, onPress: confirm ? () => restore() : () => setConfirm(true) } : undefined}>
        {current && current !== 'unknown' && <Identity label="On this phone" identity={current} />}
        <Identity label="From these words" identity={preview.key} />
        {timeout}
        {failure}
      </OnboardingStep>
    );
  }

  if (preview && scanning) return (
    <OnboardingStep icon={ShieldCheck} back={false} title="Scan your old phone"
      body="On your trusted phone, open Settings → Recovery → Move to a new phone → Show comparison code. Only scan your own screen. Never use a code someone sends you."
      secondary={{ label: 'Cancel', onPress: () => setScanning(false) }}>
      {timeout}
      <PracticeScanner onScan={raw => {
        const scanned = compareCode(raw, preview.key, chain());
        setReview(false);
        if (scanned === 'match' || (comparison !== 'different' && comparison !== 'network')) setComparison(scanned);
        setScanning(false);
      }} />
    </OnboardingStep>
  );

  if (preview && result === 'unverified' && (comparison === 'different' || comparison === 'network')) return (
    <OnboardingStep icon={ShieldAlert} back={false}
      title={comparison === 'network' ? 'Different networks' : 'These wallets don’t match'}
      body="Nothing has changed. Check that you used the right backup and phone."
      primary={{ label: 'Try other words', onPress: clear }}
      secondary={{ label: 'Scan again', onPress: () => setScanning(true) }}>
      {timeout}
    </OnboardingStep>
  );

  if (preview && result === 'unverified' && (!preview.file || !!comparison) && !review && comparison !== 'match') return (
    <OnboardingStep icon={ShieldAlert} back={false} title="Check your wallet"
      body="These words are valid. This phone can’t tell if they’re for the wallet you meant to restore. Compare with your old phone if you still have it."
      primary={{ label: 'Scan old phone', onPress: () => setScanning(true) }}
      secondary={{ label: 'Continue without scanning', onPress: () => setReview(true) }}>
      {timeout}
      <Identity label="From these words" identity={preview.key} />
      {comparison && <Body tone="error">{comparison === 'expired' ? 'Check both clocks and show a fresh code.' : 'Use the comparison code in Move to a new phone.'}</Body>}
      {manual && <Body>{preview.key.match(/.{1,6}/g)?.join(' ')}</Body>}
      <Button variant="secondary" label={manual ? 'Hide full key' : 'Compare by hand'} onPress={() => setManual(!manual)} />
      {manual && <Body tone="muted">Compare every group with Settings → Recovery → Move to a new phone → Show comparison code on your old phone.</Body>}
      <TextButton label="Try other words" onPress={clear} />
    </OnboardingStep>
  );

  if (preview?.expected.repair === 'empty' || preview?.expected.repair === 'committed-empty') return (
    <OnboardingStep icon={ShieldAlert} back={false} title="Your local records are missing"
      body="These words match your key, but this phone no longer has its wallet database. Check your old phone or another copy first. An empty wallet won’t recover certificates, payment history or a digital ID."
      primary={{ label: 'Keep looking for my records', disabled: busy, onPress: clear }}
      secondary={{ label: 'Use my key with empty records', disabled: busy, onPress: () => restore() }}>
      {timeout}
      {failure}
    </OnboardingStep>
  );

  if (preview) {
    const repair = preview.expected.repair;
    const unverified = result === 'unverified' && !preview.file && comparison !== 'match';
    return (
      <OnboardingStep icon={unverified ? ShieldAlert : ShieldCheck} back={false}
        title={preview.file ? 'Your file and words match' : unverified ? 'Use this unverified wallet?' : comparison === 'match' ? 'Both phones match'
          : repair === 'files' || repair === 'marker' ? 'Saved records match' : repair ? 'Finish setup' : 'These words match'}
        body={preview.file ? 'File from ' + new Date(preview.file.created).toLocaleDateString() + ' · ' + preview.file.count + (preview.file.count === 1 ? ' certificate' : ' certificates') + '. Check this is your wallet. Switching later requires removing it from this phone. You’ll review the records separately.'
          : unverified ? 'A different valid backup opens a separate wallet. Once this phone is set up, you can’t switch here without removing its wallet. Check your written backup first.'
          : repair === 'files' || repair === 'marker' ? 'Your words opened a copy of the local wallet database. Unlock your device to reconnect it. Ask issuers which credentials are still valid.'
          : repair ? 'Your words match the wallet selected during setup. Unlock your device to finish the repair.'
          : comparison === 'match' ? 'The code on your old phone matches the full identity key from these words.'
          : 'We’ll check your saved key. If it can’t be read, we’ll use your words to restore the same key.'}
        primary={{ label: repair ? 'Repair wallet' : result === 'match' ? 'Open this wallet' : 'Restore wallet key', onPress: () => restore(), busy }}
        secondary={{ label: 'Try other words', disabled: busy, onPress: clear }}>
        <Identity label="Identity key" identity={preview.key} />
        {!!preview.file?.removed && <Body>This file includes removal history. Restore it before opening older copies to keep removed certificates out.</Body>}
        {!!preview.file?.pending && <Body tone="error">This file is incomplete. Keep the original phone and any newer copies.</Body>}
        {preview.file && result === 'unverified' && (comparison === 'match'
          ? <Body>Both phones match.</Body>
          : <>
            <Body>Old phone not compared. A different set of matching words and records can open another wallet.</Body>
            <TextButton label="Compare with old phone" disabled={busy} onPress={() => setScanning(true)} />
          </>)}
        {unverified && <TextButton label="Compare with old phone" disabled={busy} onPress={() => setReview(false)} />}
        <Body tone="muted">Your words restore the key. Use an encrypted identity file to bring back saved ID records and certificates.</Body>
        {timeout}
        {failure}
      </OnboardingStep>
    );
  }

  return (
    <OnboardingStep icon={LifeBuoy} back={!busy} title={checkOnly ? 'Check my backup' : 'Restore your wallet'}
      body="Enter your 24 words in order, separated by spaces. Use a trusted device and keyboard in private. Assert holds the words and key in app memory during recovery."
      primary={{ label: 'Check my words', onPress: check, busy, disabled: count !== 24 }}>
      <Field label={'Recovery phrase · ' + count + ' of 24 words'} accessibilityLabel={'Recovery phrase, ' + count + ' of 24 words'}
        value={busy ? '' : phrase} editable={!busy} onChangeText={v => { if (busy) return; extend(); setPhrase(v); setError(undefined); }}
        multiline numberOfLines={5} textAlignVertical="top" autoCapitalize="none" autoComplete="off"
        autoCorrect={false} spellCheck={false} importantForAutofill="no" contextMenuHidden style={{ minHeight: 120 }} />
      {count > 24 && <Body tone="error">{phraseErrorCopy(normalized)}</Body>}
      {timeout}
      {failure}
      <PhraseWarning restoring />
    </OnboardingStep>
  );
}
