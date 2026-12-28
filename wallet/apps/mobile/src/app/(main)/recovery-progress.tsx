import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { BadgeCheck, CircleCheck, IdCard, KeyRound, LifeBuoy, ShieldAlert, ShieldQuestion, Smartphone, TriangleAlert, UsersRound } from '@/components/icons';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { Body, Button, Spinner, TextButton } from '@/components/ui';
import { Group } from '@/components/Group';
import { useBackupStatus } from '@/platform/backupGate';
import { currentRecords, finishWithAvailableCards } from '@/platform/identityBackup';
import { identityIntent, lastCopy, lastInspection } from '@/platform/identityIntent';
import { withWalletSession } from '@/platform/wallet';
import { recordDigest } from '@/recovery/identityFile';
import { Choice, RecoveryPage, Tip } from '@/recovery/RecoveryUI';

async function readProgress() {
  return withWalletSession(async wallet => {
    const subject = (await wallet.getPublicKey({ identityKey: true })).publicKey;
    const resume = !!await identityIntent(subject);
    try {
      const { records, localId, did } = await currentRecords(wallet);
      const copy = await lastCopy(subject);
      const missing = records.missingCards?.length ?? 0;
      const unresolved = records.unfinishedDid || !!records.pending?.length;
      const partial = unresolved || missing > 0;
      const expected = recordDigest(records);
      let backup = 'Save or check a file';
      if (partial) backup = 'Incomplete';
      else if (copy) backup = copy.digest === expected
        ? 'Matches file created on ' + new Date(copy.created).toLocaleDateString() : 'Update needed';
      else if (!did && !records.certificates.length && !records.removed?.length) backup = 'No records on this phone';
      else if (await lastInspection(subject)) backup = 'Checked file differs · Review records';
      return { resume, backup, details: {
        missing, expected, unresolved, localId, networkId: !!did, count: records.certificates.length,
        canExport: !!(did || records.certificates.length || records.removed?.length),
      } };
    } catch { return { resume, backup: 'Records need a check' }; }
  });
}

export default function RecoveryProgress() {
  const [status, setStatus] = useState<Awaited<ReturnType<typeof readProgress>> | 'locked'>();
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
  return (
    <RecoveryPage title="Recovery"
      body="Your 24 words recover your wallet key. Keep a separate encrypted file for your ID and certificates.">
      {progress?.resume && <Group>
        <Choice icon={TriangleAlert} title={checked?.missing ? 'Finish restoring your certificates' : 'Finish restoring your ID'} detail="Open your matching file to review the missing records." onPress={openFile} />
      </Group>}
      {!!checked?.missing && <View className="gap-3 rounded-3xl bg-card p-5" accessibilityLiveRegion="polite">
        <Body>{checked.missing} {checked.missing === 1 ? 'certificate is' : 'certificates are'} still missing.{checked.canExport ? ' You can save a partial backup now.' : ''}</Body>
        {confirm ? <>
          <Body>Clear the reminder for missing certificates? Nothing will be deleted. You can still add them later. ID and issuer checks stay in place.</Body>
          {error && <Body tone="error">Couldn’t confirm this change. Check your records again and unlock to retry.</Body>}
          <Button label={checked.count ? 'Keep these certificates' : 'Clear certificate reminder'} busy={busy} onPress={() => void finish()} />
          <Button label="Keep looking" disabled={busy} variant="secondary" onPress={() => { setConfirm(false); setError(false); }} />
        </> : <TextButton label="Finish with available certificates" onPress={() => setConfirm(true)} />}
      </View>}
      {status === 'locked' ? <Group>
        <Choice icon={LifeBuoy} title="Wallet check paused" detail="Get help unlocking this wallet" onPress={() => router.push('/(onboarding)/unlock-help')} />
      </Group> : <Group>
        <Choice icon={KeyRound} title="Recovery phrase"
          detail={backup === 'quiz' ? 'Quiz passed' : backup === 'restored' ? 'Key restored · Check your written copy' : backup === null ? 'Checking…' : 'Save and check your words'}
          onPress={() => router.push(backup === 'unchecked' ? '/backup' : '/recovery-phrase')} />
        <Choice icon={IdCard} title="Identity backup" detail={progress?.backup ?? 'Checking…'} onPress={openFile} />
        <Choice icon={UsersRound} title="Recovery contacts" detail="Practice only · Can’t restore your key" onPress={() => router.push('/(onboarding)/contacts')} />
      </Group>}
      {status !== 'locked' && <Group>
        <Choice icon={BadgeCheck} title="Check my recovery options" detail="Compare your words and check a saved file"
          onPress={() => setChecking(value => !value)} expanded={checking} />
        {checking && <>
          <Choice icon={KeyRound} title="Check my 24 words" onPress={() => router.push('/check-backup')} />
          <Choice icon={IdCard} title="Check an identity file" detail="Open a file, review it and choose Done" onPress={openFile} />
        </>}
        <Choice icon={Smartphone} title="Move to a new phone" onPress={() => router.push('/move-wallet')} />
      </Group>}
      <Group title="Security and emergencies">
        <Choice icon={ShieldAlert} title="Someone may have my words" onPress={() => router.push('/(onboarding)/exposed')} />
        <Choice icon={Smartphone} title="My phone was lost or stolen" onPress={() => router.push('/(onboarding)/stolen')} />
        <Choice icon={LifeBuoy} title="I can’t unlock my wallet" onPress={() => router.push('/(onboarding)/unlock-help')} />
        <Choice icon={ShieldQuestion} title="I need a replacement" detail="Check with my issuer and services" onPress={() => router.push('/(onboarding)/replacement-help')} />
      </Group>
      {!status ? <Spinner /> : progress && <View className="gap-5 rounded-3xl bg-card p-5" accessibilityLiveRegion="polite">
        <Tip icon={CircleCheck} title="Wallet key and storage opened" body="Keep any working copy until you’ve confirmed access everywhere." />
        {(!checked || checked.unresolved) && <Tip icon={TriangleAlert} title="Some records are incomplete"
          body="Keep your original phone. Open the file with your completed ID or check the original request with your issuer." />}
        {checked && <>
          <Tip icon={checked.networkId || checked.localId ? CircleCheck : ShieldQuestion}
            title={checked.networkId ? 'Digital ID records match' : checked.localId ? 'Local ID matches' : 'No ID records found'}
            body={checked.networkId ? 'The signed transactions match your key. Current network status is unchecked.'
              : checked.localId ? 'Your self-signed card matches this key.' : 'If you had an ID, check your old phone or identity file first.'} />
          <Tip icon={checked.count ? CircleCheck : ShieldQuestion}
            title={checked.count ? checked.count + (checked.count === 1 ? ' readable certificate' : ' readable certificates') : 'No certificates found'}
            body={checked.count ? 'Signatures checked. Confirm current acceptance with each issuer.' : 'Use your encrypted file or ask your issuer about replacement.'} />
        </>}
        <Tip icon={ShieldQuestion} title="Service access unchecked" body="Sign in to each service separately. Private presentations require device authorization and current proofs." />
      </View>}
      {status && <TextButton label="Check again" onPress={() => setRetry(n => n + 1)} />}
      <Body tone="muted">Other copies of your key still work. If someone has your words, contact each service right away.</Body>
      <TextButton label="Go to Identity" onPress={() => { if (router.canDismiss()) router.dismissAll(); router.replace('/'); }} />
    </RecoveryPage>
  );
}
