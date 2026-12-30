import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { Body, Button, TextButton } from '@/components/ui';
import { KeyRound } from '@/components/icons';
import { changeFolder, chooseFolder } from '@/platform/automaticBackup';
import { activeGeneration } from '@/platform/keyVault';
import { savedFolder } from '@/platform/identityIntent';
import { withWalletSession } from '@/platform/wallet';
import { RecoveryArt } from '@/recovery/RecoveryArt';
import { RecoveryPage, Tip } from '@/recovery/RecoveryUI';

export default function AutomaticCopies() {
  const [paused, setPaused] = useState(false);
  const [pending, setPending] = useState<string>();
  const [saved, setSaved] = useState<number | null>();
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, retry] = useState(0);
  const running = useRef(false);
  const focused = useRef(false);
  const session = usePrivateScreen(() => setPending(undefined));
  useFocusEffect(useCallback(() => {
    let live = true;
    focused.current = true;
    withWalletSession(async wallet => {
      const folder = await savedFolder((await wallet.getPublicKey({ identityKey: true })).publicKey);
      return { folder, stale: !!folder && folder.generation !== await activeGeneration() };
    }).then(({ folder, stale }) => { if (live) { setSaved(folder?.saved ?? null); setPaused(stale); } },
      () => { if (live) fail('Unlock to check your folder again.'); });
    return () => { live = false; focused.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]));

  // Android can lock the wallet while the OS picker is open. Keep only the
  // selected grant in memory until the user returns and confirms a fresh check.
  async function pick() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    fail('');
    try {
      const token = await chooseFolder();
      if (focused.current) setPending(token);
    } catch {
      if (focused.current) fail('No folder selected. Your settings haven’t changed.');
    } finally { running.current = false; setBusy(false); }
  }

  async function change(stop = false) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    fail('');
    try {
      if (!stop && !pending) return;
      await changeFolder(stop ? null : pending!, session());
      setPending(undefined);
    } catch {
      if (focused.current) fail(stop ? 'Couldn’t confirm the change. Check again.' :
        'Couldn’t confirm a new copy. Check your folder, unlock and try again. Finish any restore first.');
    } finally {
      running.current = false;
      setBusy(false);
      if (focused.current) retry(n => n + 1);
    }
  }

  return <RecoveryPage title={pending ? 'Use this folder?' : 'Automatic copies'} art={<RecoveryArt scene="file" />}
    body={pending ? 'Assert may be able to see everything in the folder you chose. Use a private folder just for Assert.'
      : 'When you return to Identity, Assert can save changes in a new encrypted file. Older copies stay in the folder.'}
    info={{ title: 'What gets saved?', body: 'Your ID, certificates and list of removed cards. Your 24 words stay out of the file.\n\nChoose a private folder just for Assert. Your phone may let Assert see everything in it. The storage provider can see file names and dates. Check that the folder syncs to another device.\n\nCopies pause during a restore or an unfinished request. Turning this off keeps all saved files.' }}>
    {pending ? null : paused ? <Body>Paused · Pick your folder again after a wallet repair.</Body> : saved === null ? <Body>Off · Choose a private folder you can reach from another phone.</Body>
      : saved ? <Body>On · Last copy checked {new Date(saved).toLocaleString()}. Check your folder on another device too.</Body> : null}
    <Tip icon={KeyRound} title="Keep your words separate" body="Anyone with both can open your records." />
    {error && <Body tone="error">{error}</Body>}
    {pending ? <>
      <Body>Save an encrypted copy here now and when your records change?</Body>
      <Button label="Unlock and save a copy" busy={busy} onPress={() => void change()} />
      <TextButton label="Cancel" disabled={busy} onPress={() => setPending(undefined)} />
    </> : saved === undefined ? (error ? <TextButton label="Check again" onPress={() => { fail(''); retry(n => n + 1); }} /> : <Body>Checking…</Body>) :
      <>
        <Button label={saved ? 'Pick a folder to save again' : 'Choose a folder'} busy={busy} onPress={() => void pick()} />
        {!!saved && <TextButton label="Turn off automatic copies" disabled={busy} onPress={() => void change(true)} />}
      </>}
  </RecoveryPage>;
}
