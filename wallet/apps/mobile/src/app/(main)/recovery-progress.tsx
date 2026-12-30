import { pilotEnabled } from '@/config';
import { shortSerial } from '@/certificate/display';
import { RecoveryArt } from '@/recovery/RecoveryArt';
import { advice, nextStep } from '@/recovery/readiness';
import { activeGeneration } from '@/platform/keyVault';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { BadgeCheck, CircleCheck, IdCard, KeyRound, LifeBuoy, ShieldAlert, ShieldQuestion, Smartphone, TriangleAlert, UsersRound } from '@/components/icons';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { Body, Button, Spinner, TextButton } from '@/components/ui';
import { Details } from '@/components/Section';
import { Group } from '@/components/Group';
import { useBackupStatus } from '@/platform/backupGate';
import { currentRecords, finishWithAvailableCards } from '@/platform/identityBackup';
import { identityIntent, lastCopy, lastInspection, lastQuiz, lastWords, savedFolder } from '@/platform/identityIntent';
import { withWalletSession } from '@/platform/wallet';
import { recordDigest } from '@/recovery/identityFile';
import { backupInfo } from '@/recovery/topics';
import { Choice, RecoveryPage, Tip } from '@/recovery/RecoveryUI';

async function readProgress() {
  return withWalletSession(async wallet => {
    const subject = (await wallet.getPublicKey({ identityKey: true })).publicKey;
    const resume = !!await identityIntent(subject);
    try {
      const { records, localId, did, unreviewedRemovals } = await currentRecords(wallet);
      const copy = await lastCopy(subject);
      const opened = await lastInspection(subject);
      const fileCheck = opened?.digest === recordDigest(records) ? opened.checked : undefined;
      const words = await lastWords(subject);
      const quiz = await lastQuiz(subject);
      const folder = await savedFolder(subject);
      const missing = records.missingCards?.length ?? 0;
      const unresolved = records.unfinishedDid || !!records.pending?.length;
      const partial = unresolved || missing > 0;
      const expected = recordDigest(records);
      let backup = 'Save or check a file';
      if (unreviewedRemovals.length) backup = 'Review removed cards';
      else if (partial) backup = 'Incomplete';
      else if (copy) backup = copy.digest === expected
        ? fileCheck ? 'Matches · Opened ' + new Date(fileCheck).toLocaleDateString() : 'Saved · Try opening your file' : 'Update needed';
      else if (!did && !records.certificates.length && !records.removed?.length) backup = 'No records on this phone';
      else if (opened) backup = 'Checked file differs · Review records';
      const canExport = !!(did || records.certificates.length || records.removed?.length);
      const folderFailed = !!folder && (folder.generation !== await activeGeneration() || folder.digest !== expected);
      const issued = records.certificates.filter(c => c.certifier !== subject).map(c => c.serialNumber);
      return { resume, backup, details: {
        words, quiz, issued, auto: !!folder, folderFailed, complete: !partial && !unreviewedRemovals.length,
        matches: copy?.digest === expected, fileCheck,
        missing, expected, unresolved, localId, networkId: !!did, count: records.certificates.length,
        canExport,
      } };
    } catch { return { resume, backup: 'Records need a check' }; }
  });
}

export default function RecoveryProgress() {
  const [status, setStatus] = useState<Awaited<ReturnType<typeof readProgress>> | 'locked'>();
  const [expanded, expand] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const running = useRef(false);
  const session = usePrivateScreen(() => { setConfirm(false); setError(false); });
  const backup = useBackupStatus();
  const [retry, setRetry] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    setStatus(undefined);
    setConfirm(false);
    setError(false);
    readProgress().then(value => { if (active) setStatus(value); }, () => { if (active) setStatus('locked'); });
    return () => { active = false; };
    // Refresh on demand as well as when returning from another screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retry]));
  const progress = typeof status === 'object' ? status : undefined;
  const checked = progress?.details;
  async function finish() {
    if (!checked?.missing || !confirm || running.current) return;
    const active = session();
    running.current = true;
    setBusy(true);
    setError(false);
    try {
      await finishWithAvailableCards(checked.expected, active);
      if (active()) setRetry(n => n + 1);
    } catch {
      if (active()) setError(true);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  const openFile = () => router.push('/identity-file');
  const step = checked && backup && nextStep({ ...checked, status: backup, hasRecords: checked.canExport, resume: !!progress?.resume });
  const action = () => {
    if (step === 'saveWords') router.push('/backup');
    else if (step === 'checkWords' || step === 'current') router.push('/check-backup');
    else if (step === 'checkFile') router.push('/test-backup');
    else if (step === 'folder') router.push('/automatic-copies');
    else openFile();
  };
  return (
    <RecoveryPage title="Recovery"
      art={step === 'current' ? <RecoveryArt scene="ready" /> : undefined}
      info={backupInfo}
      body="Your words open the wallet. Your file brings back your cards."
      primary={step && !progress?.resume && !checked?.missing ? { label: step === 'current' ? 'Practice recovery' : advice[step], onPress: action } : undefined}>
      {progress?.resume && <Group>
        <Choice icon={TriangleAlert} title={checked?.missing ? 'Finish restoring your certificates' : 'Finish restoring your ID'} detail="Open the file you chose during setup to check the records." onPress={openFile} />
      </Group>}
      {!!checked?.missing && <View className="gap-3 rounded-3xl bg-card p-5" accessibilityLiveRegion="polite">
        <Body>{checked.missing} {checked.missing === 1 ? 'certificate is' : 'certificates are'} still missing.{checked.canExport ? ' You can save a partial backup now.' : ''}</Body>
        {confirm ? <>
          <Body>Clear this reminder? You can add missing cards later. Nothing gets deleted. ID and issuer checks still apply.</Body>
          {error && <Body tone="error">Couldn’t confirm this change. Check your records again and unlock to retry.</Body>}
          <Button label={checked.count ? 'Keep these certificates' : 'Clear certificate reminder'} busy={busy} onPress={() => void finish()} />
          <Button label="Keep looking" disabled={busy} variant="secondary" onPress={() => { setConfirm(false); setError(false); }} />
        </> : <TextButton label="Finish with available certificates" onPress={() => setConfirm(true)} />}
      </View>}
      {status === 'locked' ? <Group>
        <Choice icon={LifeBuoy} title="Wallet check paused" detail="Get help unlocking this wallet" onPress={() => router.push('/(onboarding)/unlock-help')} />
      </Group> : <Group title="Your backup">
        <Choice icon={KeyRound} title="24 recovery words"
          detail={checked?.words && backup !== 'unchecked' ? 'All 24 checked ' + new Date(checked.words).toLocaleDateString() : checked?.quiz || backup === 'quiz' ? 'Quiz passed · Check all 24' : backup === 'restored' ? 'Key restored · Check your written copy' : backup === null ? 'Checking…' : 'Save and check your words'}
          onPress={() => router.push(backup === 'unchecked' ? '/backup' : '/recovery-phrase')} />
        <Choice icon={IdCard} title="Identity backup" detail={progress?.backup ?? 'Checking…'} onPress={openFile} />
        <Choice icon={Smartphone} title="Move to a new phone" onPress={() => router.push('/move-wallet')} />
      </Group>}
      <Details icon={ShieldAlert} title="Lost phone, words or access?">
        <Group>
          <Choice icon={ShieldAlert} title="Someone may have my words" onPress={() => router.push('/(onboarding)/exposed')} />
          <Choice icon={Smartphone} title="My phone was lost or stolen" onPress={() => router.push('/(onboarding)/stolen')} />
          <Choice icon={LifeBuoy} title="I can’t unlock my wallet" onPress={() => router.push('/(onboarding)/unlock-help')} />
          <Choice icon={ShieldQuestion} title="I need a replacement ID" onPress={() => router.push('/(onboarding)/replacement-help')} />
        </Group>
      </Details>
      {status !== 'locked' && <Group>
        <Choice icon={BadgeCheck} title="More recovery options"
          onPress={() => setChecking(value => !value)} expanded={checking} />
        {checking && <>
        {!!checked?.canExport && backup !== 'unchecked' && <Choice icon={ShieldQuestion} title="Automatic copies"
          detail={checked.folderFailed ? 'Check your folder' : checked.auto ? 'On · Saves changes on Home' : 'Off · Choose a private folder'} onPress={() => router.push('/automatic-copies')} />}

          {backup && backup !== 'unchecked' && <Choice icon={KeyRound} title="Check my 24 words" onPress={() => router.push('/check-backup')} />}
          {backup && backup !== 'unchecked' && <Choice icon={IdCard} title="Check an identity file" detail="No cards will be added" onPress={() => router.push('/test-backup')} />}
          {pilotEnabled() && <Choice icon={UsersRound} title="Test wallet recovery" detail="Pilot · Test wallets only" onPress={() => router.push('/(onboarding)/assisted-pilot')} />}
          <Choice icon={UsersRound} title="Recovery contacts" detail="Practice only · Can’t restore your key" onPress={() => router.push('/(onboarding)/contacts')} />
        </>}
      </Group>}
      {checking && progress && <Group>
        <Choice icon={IdCard} title="My cards and accounts" detail={checked ? checked.count + (checked.count === 1 ? ' readable card' : ' readable cards') + (checked.issued?.length ? ' · Check, pause or replace' : '') : 'Records need a check'}
          expanded={expanded} onPress={() => expand(v => !v)} />
        {expanded && checked?.issued?.map(serial => <Choice key={serial} icon={BadgeCheck} title={'Card ' + shortSerial(serial)}
          detail="Check, pause or replace" onPress={() => router.push({ pathname: '/certificate/[serial]', params: { serial: encodeURIComponent(serial) } })} />)}
      </Group>}
      {!status ? <Spinner /> : progress && ((checking && expanded) || !checked || !!checked.unresolved) && <View className="gap-5 rounded-3xl bg-card p-5" accessibilityLiveRegion="polite">
        <Tip icon={CircleCheck} title="Wallet checked on this phone" body="Keep your old phone until you’ve checked each account." />
        {(!checked || checked.unresolved) && <Tip icon={TriangleAlert} title="Some records are incomplete"
          body="Keep your old phone. Open your saved file or ask the issuer about your request." />}
        {checked && <>
          <Tip icon={checked.networkId || checked.localId ? CircleCheck : ShieldQuestion}
            title={checked.networkId ? 'Digital ID records match' : checked.localId ? 'Local ID matches' : 'No ID records found'}
            body={checked.networkId ? 'Network status hasn’t been checked.'
              : checked.localId ? 'This is a card you signed yourself.' : 'If you had an ID, check your old phone or identity file first.'} />
          <Tip icon={checked.count ? CircleCheck : ShieldQuestion}
            title={checked.count ? checked.count + (checked.count === 1 ? ' readable certificate' : ' readable certificates') : 'No certificates found'}
            body={checked.count ? 'Ask each issuer if the cards still work.' : 'Use your encrypted file or ask your issuer about replacement.'} />
        </>}
        <Tip icon={ShieldQuestion} title="Check your accounts" body="Sign in to each service separately."
          info={{ title: 'Why check each account?', body: 'Opening your wallet doesn’t tell you which services will accept your ID. To share proof privately, you need to unlock your phone and have up-to-date proof.' }} />
      </View>}
      {(checking || status === 'locked' || (progress && !checked)) && <TextButton label="Check again" onPress={() => setRetry(n => n + 1)} />}
      {progress?.resume && <Body tone="muted">Restoring here won’t lock another phone.</Body>}
    </RecoveryPage>
  );
}
