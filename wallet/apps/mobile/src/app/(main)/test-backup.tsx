import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { shortSerial } from '@/certificate/display';
import { Details } from '@/components/Section';
import { IdCard, TriangleAlert } from '@/components/icons';
import { Body } from '@/components/ui';
import { useBackedUp } from '@/platform/backupGate';
import { rehearseIdentity } from '@/platform/identityBackup';
import { chooseIdentityFile, fileMessage } from '@/recovery/filePicker';
import { RecoveryArt } from '@/recovery/RecoveryArt';
import { RecoveryPage, Tip } from '@/recovery/RecoveryUI';

export default function TestBackup() {
  const backedUp = useBackedUp();
  const [file, select] = useState<string>();
  const [result, show] = useState<Awaited<ReturnType<typeof rehearseIdentity>>>();
  const [error, report] = useState<string>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const focused = useRef(false);
  const session = usePrivateScreen(() => { show(undefined); report(undefined); });
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; select(undefined); };
  }, []));
  async function check() {
    if (running.current) return;
    const active = session();
    running.current = true;
    setBusy(true);
    report(undefined);
    try {
      if (!file) {
        // The system picker may background Assert. Only retain encrypted bytes.
        const raw = await chooseIdentityFile();
        if (focused.current && raw) select(raw);
      } else {
        const summary = await rehearseIdentity(file, active);
        if (active()) { show(summary); select(undefined); }
      }
    } catch (e) {
      if (focused.current && (!file || active())) { report(fileMessage(e)); select(undefined); }
    } finally { running.current = false; setBusy(false); }
  }
  const done = () => router.canGoBack() ? router.back() : router.replace('/recovery-progress');
  if (backedUp === false) return <RecoveryPage title="Save your words first" body="You’ll need all 24 to open a saved file on a new phone."
    primary={{ label: 'Save my 24 words', onPress: () => router.push('/backup') }} />;
  if (result) {
    const { review, count } = result;
    const partial = !!(result.pending || review.paused || result.unfinishedDid || review.unfinishedDid || result.missingCards?.length);
    const matches = !partial && review.matchesCurrent && !review.skipped && !review.heldRemovals.length;
    return <RecoveryPage guide title={matches ? 'Your file matches' : partial ? 'Some records are missing' : 'Your file is different'}
      body={matches ? 'This wallet can open the file. Its records match this phone.' : 'Keep your old phone and all your files. Review the differences before restoring.'}
      art={matches ? <RecoveryArt scene="ready" /> : undefined}
      primary={{ label: 'Done', onPress: done }} secondary={{ label: 'Try another file', onPress: () => show(undefined) }}>
      <Tip icon={IdCard} title={count + (count === 1 ? ' card in this file' : ' cards in this file')}
        body={'Saved ' + new Date(result.created).toLocaleDateString() + (result.networkId ? ' · Digital ID' : result.localId ? ' · Local ID' : '')} />
      {!!count && <Details title="Cards in this copy" icon={IdCard}>
        {result.fileSerials.map(serial => <Body key={serial}>Passport · {shortSerial(serial)}</Body>)}
      </Details>}
      {!!(review.skipped || review.heldRemovals.length) && <Tip icon={TriangleAlert} title="Check removed cards" body="Some cards were removed here or in the file. They may not come back." />}
      <Body tone="muted">No records were restored. This test doesn’t check whether an issuer still accepts a card.</Body>
    </RecoveryPage>;
  }
  return <RecoveryPage guide art={<RecoveryArt scene="file" />} title={file ? 'Ready to check' : 'Try your saved file'}
    body={file ? 'Unlock to see what’s inside. This won’t change your cards.' : 'Choose the identity file you’d use on a new phone. A successful check saves the date.'}
    primary={{ label: file ? 'Unlock and check' : 'Choose file', onPress: check, busy, disabled: !backedUp }}
    secondary={{ label: file ? 'Pick a different file' : 'Finish without a file', onPress: file ? () => select(undefined) : done, disabled: busy }}>
    {error && <Body tone="error">{error}</Body>}
  </RecoveryPage>;
}
