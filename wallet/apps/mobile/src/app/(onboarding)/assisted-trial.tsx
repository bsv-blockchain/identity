import { Directory, File } from 'expo-file-system';
import { Redirect } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { Group } from '@/components/Group';
import { CreditCard, HandHeart, ScanLine, Smartphone, UsersRound } from '@/components/icons';
import { Body, TextButton } from '@/components/ui';
import { appLevelCheck } from '@/platform/keyVault';
import { deleteState, getState, setState, TRIAL_HELPER } from '@/platform/secureStore';
import { answerTrial, beginTrial, invite, makeTrialCard, newHelper, readCard, readInvitation, readTrialRequest, trialCode } from '@/recovery/assistedTrial';
import { Choice, RecoveryPage } from '@/recovery/RecoveryUI';
import { QR, PracticeScanner } from '@/recovery/PracticeVisuals';
import { trialEnabled } from '@/config';

type Stage =
  | { page: 'home' }
  | { page: 'saved' }
  | { page: 'done' }
  | { page: 'scan-request' }
  | { page: 'scan-helper'; first?: string }
  | { page: 'confirm-helper'; raw: string; first?: string; until: number }
  | { page: 'consent'; raw: string; until: number }
  | { page: 'invitation'; raw: string; until: number }
  | { page: 'reply'; raw: string; until: number }
  | { page: 'choose'; card: string }
  | { page: 'request'; session: ReturnType<typeof beginTrial>; until: number }
  | { page: 'scan-reply'; session: ReturnType<typeof beginTrial>; until: number };

export default function TrialRoute() {
  return trialEnabled() ? <Trial /> : <Redirect href="/(onboarding)/contacts" />;
}

function Trial() {
  const [stage, show] = useState<Stage>({ page: 'home' });
  const [error, fail] = useState<string>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const expired = useRef(0);
  function reset() {
    expired.current++;
    show({ page: 'home' });
    fail(undefined);
  }
  const session = usePrivateScreen(reset);
  const until = 'until' in stage ? stage.until : undefined;
  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(() => { reset(); fail('Code expired. Start again with both phones together.'); }, Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [until]);

  async function run(work: (live: () => boolean) => Promise<Stage>, picker = false) {
    if (running.current) return;
    const active = session();
    const epoch = expired.current;
    const live = () => active() && epoch === expired.current && (!until || Date.now() < until);
    running.current = true;
    setBusy(true);
    fail(undefined);
    try {
      const result = await work(live);
      // A file picker can background Assert. Only disposable file data
      // or a save confirmation may cross that boundary.
      if (live() || picker) show(result);
    } catch {
      if (live() || picker) {
        reset();
        fail('Couldn’t complete the trial. Check the card, paired phone, code expiry and screen lock. Your wallet is unchanged.');
      }
    } finally { running.current = false; setBusy(false); }
  }
  const common = { practice: true, back: reset };
  if (stage.page === 'home') return (
    <RecoveryPage title="Try assisted recovery" practice
      info={{ title: 'What will I need?', body: 'Meet two people with their own phones. Save the trial card file somewhere you can reach without this phone. You need that file and either helper to get the test key back.' }}
      body="Try a test key with two helpers. Your real wallet still needs its 24 words.">
      {error && <Body tone="error">{error}</Body>}
      {busy ? <Body>Checking…</Body> : <>
        <Group title="My trial">
          <Choice icon={UsersRound} title="Set up two helpers" detail="Meet both people with their own phones" onPress={() => show({ page: 'scan-helper' })} />
          <Choice icon={CreditCard} title="Open my trial card" detail="Try it on a replacement phone" onPress={() => void run(async () => {
            const file = await File.pickFileAsync({});
            if (file.canceled) return { page: 'home' };
            if (!file.result.size || file.result.size > 4096) throw new Error();
            const card = await file.result.text();
            readCard(card);
            return { page: 'choose', card };
          }, true)} />
        </Group>
        <Group title="I’m helping">
          <Choice icon={HandHeart} title="Show my helper code" detail="Save a test key on this phone" onPress={() => void run(async live => {
            await appLevelCheck('Set up this trial helper');
            const saved = await getState(TRIAL_HELPER);
            const token = saved ?? newHelper();
            if (!live()) throw new Error();
            if (!saved) await setState(TRIAL_HELPER, token);
            if (await getState(TRIAL_HELPER) !== token) throw new Error();
            const now = Date.now();
            return { page: 'invitation', raw: invite(token, now), until: now + 300000 };
          })} />
          <Choice icon={ScanLine} title="Scan a request" onPress={() => show({ page: 'scan-request' })} />
        </Group>
        <TextButton label="Forget my trial helper key" onPress={() => Alert.alert('Stop helping?', 'All trial cards paired with this phone will lose this helper. The other helper can still help.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Forget', style: 'destructive', onPress: () => void run(async live => {
            await appLevelCheck('Remove my trial helper key');
            if (live()) await deleteState(TRIAL_HELPER);
            return { page: 'home' };
          }) },
        ])} />
      </>}
    </RecoveryPage>
  );
  if (stage.page === 'scan-helper' || stage.page === 'scan-request' || stage.page === 'scan-reply') return (
    <RecoveryPage {...common} title={stage.page === 'scan-helper' ? stage.first ? 'Scan the second helper' : 'Scan the first helper'
      : stage.page === 'scan-request' ? 'Scan their request' : 'Scan the reply'}
      body={stage.page === 'scan-helper' ? 'Ask your helper to open this trial and choose Show my helper code. Use different phones.' : 'Scan the other phone in person. Decline forwarded images.'}>
      <PracticeScanner onScan={raw => void run(async () => {
        if (stage.page === 'scan-request') return { page: 'consent', raw, until: readTrialRequest(raw, Date.now()).until };
        if (stage.page === 'scan-helper') {
          return { page: 'confirm-helper', raw, first: stage.first, until: readInvitation(raw, Date.now()).until };
        }
        await stage.session.finish(raw, Date.now());
        return { page: 'done' };
      })} />
    </RecoveryPage>
  );
  if (stage.page === 'confirm-helper' || stage.page === 'consent') return (
    <RecoveryPage {...common} title="Compare both phones" body="Only continue if you recognize the person and both screens show this exact code."
      primary={{ label: stage.page === 'consent' ? 'Approve trial request' : stage.first ? 'Match and save card' : 'Match and add second helper',
        busy, onPress: () => void run(async live => {
          if (stage.page === 'consent') {
            await appLevelCheck('Approve this trial request');
            const token = await getState(TRIAL_HELPER);
            if (!token || !live()) throw new Error();
            const raw = await answerTrial(stage.raw, token, Date.now());
            return { page: 'reply', raw, until: stage.until };
          }
          const { helper } = readInvitation(stage.raw, Date.now());
          if (!stage.first) return { page: 'scan-helper', first: helper };
          const card = await makeTrialCard(stage.first, helper);
          if (!live()) throw new Error();
          const dir = await Directory.pickDirectoryAsync();
          const file = dir.createFile('Assert-Trial-' + readCard(card).id.slice(0, 10) + '.trial', 'application/octet-stream');
          file.write(card);
          if (await file.text() !== card) throw new Error();
          return { page: 'saved' };
        }, stage.page === 'confirm-helper' && !!stage.first) }}
      secondary={{ label: 'Decline', disabled: busy, onPress: reset }}>
      <Body>{trialCode(stage.raw)}</Body>
      {stage.page === 'confirm-helper' && stage.first && <Body>Choose a private folder you can reach without this phone. Each trial creates a new card.</Body>}
    </RecoveryPage>
  );
  if (stage.page === 'choose') return (
    <RecoveryPage {...common} title="Who is here?" body="Choose either of your two helpers. Your card stays on this phone.">
      <Group>{([0, 1] as const).map(index => <Choice key={index} icon={Smartphone} title={index ? 'Second helper' : 'First helper'}
        onPress={() => void run(async () => {
          const next = beginTrial(stage.card, index, Date.now());
          return { page: 'request', session: next, until: next.until };
        })} />)}</Group>
    </RecoveryPage>
  );
  if (stage.page === 'request' || stage.page === 'invitation' || stage.page === 'reply') {
    const raw = stage.page === 'request' ? stage.session.request : stage.raw;
    return (
      <RecoveryPage {...common} title={stage.page === 'request' ? 'Ask your helper' : stage.page === 'reply' ? 'Show your reply' : 'Your helper code'}
        body={stage.page === 'request' ? 'Ask your helper to choose Scan a request. Compare both codes before they approve.' : 'Show this screen in person. The code expires within five minutes.'}
        primary={stage.page === 'request' ? { label: 'Scan their reply', onPress: () => show({ ...stage, page: 'scan-reply' }) }
          : { label: 'Done', onPress: reset }}>
        <QR value={raw} label="Disposable trial code" />
        {stage.page !== 'reply' && <Body>{trialCode(raw)}</Body>}
      </RecoveryPage>
    );
  }
  return <RecoveryPage {...common} title={stage.page === 'saved' ? 'Trial card saved' : 'Trial key recovered'}
    body={stage.page === 'saved' ? 'On a replacement phone, open this trial and choose Open my trial card. Try each helper separately.'
      : 'Your card and one helper recovered the disposable key on this phone. It has been discarded. Your wallet and backup status are unchanged.'}
    primary={{ label: 'Done', onPress: reset }} />;
}
