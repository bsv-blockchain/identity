import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { shortSerial } from '@/certificate/display';
import { Details } from '@/components/Section';
import { Group } from '@/components/Group';
import { IdCard, KeyRound, ShieldCheck, Smartphone } from '@/components/icons';
import { Body, Button } from '@/components/ui';
import { unlockMessage } from '@/onboarding/restore';
import { useBackedUp } from '@/platform/backupGate';
import { exportIdentity, inspectIdentity, previewAfterRestore, restoreIdentity } from '@/platform/identityBackup';
import { chooseIdentityFile, fileMessage, saveIdentityFile, takeFile } from '@/recovery/filePicker';
import { IdentityFileError, type FileSummary } from '@/recovery/identityFile';
import { rememberCopy } from '@/platform/identityIntent';
import type { Review } from '@/recovery/identityRecords';
import { maskKey } from '@/settings/content';
import { RecoveryArt } from '@/recovery/RecoveryArt';
import { fileInfo } from '@/recovery/topics';
import { Choice, RecoveryPage, Tip } from '@/recovery/RecoveryUI';

type Selection = { raw: string; summary?: FileSummary & { review?: Review }; exporting?: boolean };

export default function IdentityFile() {
  const backedUp = useBackedUp();
  const [file, select] = useState<Selection>();
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const focused = useRef(false);
  const session = usePrivateScreen(() => {
    select(current => current && !current.exporting ? { raw: current.raw } : undefined);
    setError(undefined);
    setMessage(undefined);
  });
  useFocusEffect(useCallback(() => {
    focused.current = true;
    const raw = takeFile();
    if (raw) {
      const active = session();
      select({ raw });
      setBusy(true);
      running.current = true;
      void previewAfterRestore(raw).then(summary => {
        if (active()) select({ raw, summary });
      }, e => {
        if (active()) setError(e instanceof IdentityFileError ? fileMessage(e) : 'We couldn’t reopen the file. Unlock to check it again.');
      }).finally(() => { running.current = false; setBusy(false); });
    }
    return () => { focused.current = false; select(undefined); };
  }, [session]));

  async function run(action: 'export' | 'pick' | 'save' | 'inspect' | 'import') {
    if (running.current || !backedUp) return;
    running.current = true;
    const active = session();
    setBusy(true);
    setError(undefined);
    setMessage(undefined);
    try {
      if (action === 'pick') {
        const raw = await chooseIdentityFile();
        if (focused.current && raw) select({ raw });
      } else if (action === 'export') {
        const next = await exportIdentity(active);
        if (active()) select({ ...next, exporting: true });
      } else if (file && action === 'save' && file.exporting) {
        const name = await saveIdentityFile(file.raw);
        if (file.summary) await rememberCopy(file.summary);
        if (focused.current) {
          select(undefined);
          setMessage((file.summary?.pending ? 'Partial backup saved and checked. ' : 'Saved and checked ') + name + '. Keep the file separate from your words.');
        }
      } else if (file && !file.exporting && action === 'inspect') {
        const summary = await inspectIdentity(file.raw, active);
        if (active()) select({ ...file, summary });
      } else if (file?.summary?.review && !file.exporting && action === 'import') {
        await restoreIdentity(file.raw, file.summary.review, active);
        if (active()) {
          select(undefined);
          router.replace('/recovery-progress');
        }
      }
    } catch (e) {
      if (!focused.current) return;
      if (e instanceof IdentityFileError && e.reason === 'review' && file) select({ raw: file.raw });
      if (action === 'save') setError('Save wasn’t confirmed. Check the folder or choose another location.');
      else if (action === 'pick' || e instanceof IdentityFileError) setError(fileMessage(e));
      else if (active()) setError(e instanceof Error && e.name === 'DidHistoryPending'
        ? fileMessage(new IdentityFileError('history')) : unlockMessage(e));
    } finally { running.current = false; setBusy(false); }
  }

  const summary = file?.summary;
  const review = summary?.review;
  const changes = review && (review.added || review.addsId || review.repairs || review.removals);
  const missing = summary?.missingCards?.length ?? 0;
  const openRequest = (summary?.pending ?? 0) > missing + Number(!!summary?.unfinishedDid);
  const keeping = review?.heldRemovals?.length;
  const confirmLabel = keeping ? review.reconciled ? 'Keep cards and resolve request' : changes ? 'Keep cards and restore' : 'Keep cards on this phone'
    : review?.reconciled ? 'Resolve request and restore'
    : review?.skipped && changes ? 'Restore remaining records'
    : review?.addsId ? 'Restore identity records' : review?.repairs ? 'Restore and repair records'
      : review?.added ? 'Add missing records' : review?.removals ? 'Keep removal history' : 'Confirm records';
  return (
    <RecoveryPage title={file?.exporting ? 'Save this copy' : summary ? 'Review your records' : 'Encrypted identity file'}
      info={fileInfo}
      art={!file && !busy && !message && !error && <RecoveryArt scene="file" />}
      body={review ? 'Cards · ' + review.added + ' to add · ' + review.kept + ' already here · ' + review.skipped + ' to skip'
        : file ? summary ? 'This file matches your wallet. Check the date and contents.'
        : busy ? 'Checking your file…' : 'Unlock to check this file. Assert remembers ID and request numbers to avoid duplicates, even if you leave.'
        : 'Save your ID and certificates. You’ll need your 24 words to open this file on a new phone.'}>
      {summary && <View className="rounded-3xl bg-card p-5">
        <Tip icon={ShieldCheck} title={'Created ' + new Date(summary.created).toLocaleString()}
          body={summary.count + (summary.count === 1 ? ' signed certificate' : ' signed certificates') +
            (summary.networkId ? ' · Digital ID record' : '') + (summary.localId ? ' · Local ID' : '')} />
        <Body tone="muted">Wallet {maskKey(summary.subject)}</Body>
        {!!summary.removed && <Body>Removal history for {summary.removed} {summary.removed === 1 ? 'certificate' : 'certificates'}</Body>}
      </View>}
      {!!(summary?.pending || review?.paused) && <Tip icon={IdCard} title="Partial backup"
        body={summary?.unfinishedDid || review?.unfinishedDid ? 'Your signed ID is missing. Keep your old phone. Open the file with your finished ID before making another one.'
          : openRequest || review?.paused ? 'Keep your original phone. Check the original request with your issuer before trying again.'
            : 'You can keep the available records and add the missing certificates later.'} />}
      {!!missing && <Body>{missing} {missing === 1 ? 'certificate is' : 'certificates are'} missing from this copy.</Body>}
      {!!keeping && <View className="gap-2 rounded-2xl bg-warning/15 p-4">
        <Body>These cards are on this phone, but a backup marks them as removed.</Body>
        {review.heldRemovals.map(card => <Body key={card.serial}>
          {shortSerial(card.serial)} · {card.issuer ? 'Issuer ' + maskKey(card.issuer) : 'Self-signed'}
        </Body>)}
        <Body>Keep these cards here to continue. Leave without adding if you’re unsure.</Body>
      </View>}
      {!!review?.reconciled && <Tip icon={ShieldCheck} title="Original certificate found"
        body="The issuer used the same passport and ID for another request. Restoring stops the retry. Its details stay encrypted on this phone." />}
      {review && <View className="gap-2">
        {!!review.additions?.length && <Details icon={IdCard} title="Cards to add">
          {review.additions.map(card => <Body key={card.serial}>
            {card.issuer ? 'Passport · Issuer ' + maskKey(card.issuer) : 'Self-signed passport'} · {shortSerial(card.serial)}
          </Body>)}
        </Details>}
        {!!review.added && <Body tone="muted">Check for cards you removed after saving this file.</Body>}
        {!!review.skipped && <Body>{review.skipped === 1
          ? '1 previously removed certificate will stay removed.'
          : review.skipped + ' previously removed certificates will stay removed.'}</Body>}
        {!!review.removals && <Body>Restoring will keep {review.removals} previously removed {review.removals === 1 ? 'certificate' : 'certificates'} out of future imports. No cards will be deleted.</Body>}
        {review.addsId ? <Body>Your digital ID is in this file.</Body>
          : !!review.repairs && !review.reconciled && <Body>Restore missing ID details or request records from this file.</Body>}
        {!review.matchesCurrent && !review.skipped && !changes && !review.paused && !summary?.pending &&
          <Body>This file leaves out some records on this phone. Keep your latest complete backup.</Body>}
        {!!summary?.requestKeys?.length && <Body>Assert keeps request numbers even if you leave.</Body>}
        {!keeping && <Body tone="muted">Your existing cards stay on this phone.</Body>}
      </View>}
      {file?.exporting && <Body>Choose a private folder just for this copy. Your phone may grant Assert access to the whole folder.</Body>}
      {message && <Body>{message}</Body>}
      {error && <Body tone="error">{error}</Body>}
      {!file && backedUp && !busy && <Group>
        <Choice icon={IdCard} title="Create encrypted file" detail="Check the copy before saving" onPress={() => void run('export')} />
        <Choice icon={ShieldCheck} title="Automatic copies" detail="Save changes to a folder you choose" onPress={() => router.push('/automatic-copies')} />
        <Choice icon={Smartphone} title="Open a file" detail="Check a backup or restore records" onPress={() => void run('pick')} />
      </Group>}
      {!review && <Tip icon={KeyRound} title="Keep the file private"
        info={{ title: 'Where should I save it?', body: 'Pick a private place you can reach even if you lose this phone. Keep your words on paper somewhere else. Never send them with the file.' }}
        body="Anyone with the file and your words can read it. Keep them separate." />}
      {backedUp === false ? <Button label="Save my 24 words" onPress={() => router.push('/backup')} /> :
        (file || busy) && <Button busy={busy} disabled={!backedUp}
          label={file?.exporting ? 'Choose a folder' : review ? confirmLabel : 'Unlock to check file'}
          onPress={() => void run(file?.exporting ? 'save' : summary ? 'import' : 'inspect')} />}
      {file && <Button variant="secondary" disabled={busy} label={summary && !file.exporting ? 'Leave without adding' : 'Cancel'}
        onPress={() => { select(undefined); setError(undefined); }} />}
    </RecoveryPage>
  );
}
