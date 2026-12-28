import { Directory, File } from 'expo-file-system';
import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { Group } from '@/components/Group';
import { CreditCard, HandHeart, ScanLine, Smartphone, UsersRound } from '@/components/icons';
import { Body, Button, TextButton } from '@/components/ui';
import { pilotEnabled } from '@/config';
import { approve, forgetHelper, invitation, makeCard, recoverPilot } from '@/platform/pilot';
import { askHelper, comparePilot, readInvite, readPilot, readRequest } from '@/recovery/assistedPilot';
import { PracticeScanner, QR } from '@/recovery/PracticeVisuals';
import { RecoveryArt } from '@/recovery/RecoveryArt';
import { Choice, RecoveryPage } from '@/recovery/RecoveryUI';
import { maskKey } from '@/settings/content';

type Stage =
  | { page: 'start' | 'forget' | 'saved' | 'done' | 'scan' }
  | { page: 'pair'; first?: string }
  | { page: 'compare'; first?: string; raw: string; until: number }
  | { page: 'approve'; raw: string; until: number }
  | { page: 'invite' | 'reply'; raw: string; until: number }
  | { page: 'choose'; card: string }
  | { page: 'restore'; session: ReturnType<typeof askHelper>; until: number }
  | { page: 'ask'; session: ReturnType<typeof askHelper>; until: number };

export default function PilotRoute() {
  return pilotEnabled() ? <Pilot /> : <Redirect href="/(onboarding)/contacts" />;
}

function Pilot() {
  const [stage, show] = useState<Stage>({ page: 'start' });
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const epoch = useRef(0);
  const mounted = useRef(true);
  function reset() { epoch.current++; show({ page: 'start' }); fail(''); }
  const session = usePrivateScreen(reset);
  const until = 'until' in stage ? stage.until : undefined;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(() => { reset(); fail('Code expired. Try again with both phones together.'); }, Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [until]);

  async function run(work: (live: () => boolean) => Promise<Stage>, picker = false) {
    if (running.current) return;
    const active = session();
    const version = epoch.current;
    const live = () => active() && version === epoch.current && (!until || Date.now() < until);
    running.current = true;
    setBusy(true);
    fail('');
    try {
      const result = await work(live);
      // The OS file picker backgrounds the app. Only encrypted file data can return from it.
      if (live() || (picker && mounted.current && (result.page === 'choose' || result.page === 'saved'))) show(result);
    } catch {
      if (live() || (picker && mounted.current)) {
        reset();
        fail(stage.page === 'restore' ? 'Restore wasn’t confirmed. Reopen Assert to check setup. Use an empty phone with a screen lock.'
          : 'Check your screen lock, card and helper codes. Use separate phones and try again.');
      }
    } finally { running.current = false; setBusy(false); }
  }
  const common = { back: reset, secondary: { label: 'Cancel', onPress: reset, disabled: busy } };
  if (stage.page === 'start') return <RecoveryPage title="Test wallet recovery" art={<RecoveryArt scene="helpers" />}
    body="For test wallets only. A copy of the card and one helper can open your wallet. Keep the card away from both helpers."
    info={{ title: 'Before you start', body: 'Save your words first. Meet two people you trust. Keep a separate identity file for your records.\n\nThis pilot hasn’t had an independent review. Don’t use real IDs or funds. Making another card won’t cancel an older one. Deleting a helper key stops that phone helping everyone.' }}>
    {error && <Body tone="error">{error}</Body>}
    {busy ? <Body>Checking…</Body> : <>
      <Group title="My test wallet">
        <Choice icon={UsersRound} title="Set up two helpers" onPress={() => show({ page: 'pair' })} />
        <Choice icon={CreditCard} title="Use my card" detail="Restore on an empty phone" onPress={() => void run(async () => {
          const picked = await File.pickFileAsync({});
          if (picked.canceled) return { page: 'start' };
          if (!picked.result.size || picked.result.size > 4096) throw new Error();
          const card = await picked.result.text();
          readPilot(card);
          return { page: 'choose', card };
        }, true)} />
      </Group>
      <Group title="I’m helping">
        <Choice icon={HandHeart} title="Show my helper code" onPress={() => void run(async live => {
          const raw = await invitation(live);
          return { page: 'invite', raw, until: readInvite(raw, Date.now()).until };
        })} />
        <Choice icon={ScanLine} title="Review a request" onPress={() => show({ page: 'scan' })} />
      </Group>
      <TextButton label="Stop helping" onPress={() => show({ page: 'forget' })} />
    </>}
  </RecoveryPage>;
  if (stage.page === 'forget') return <RecoveryPage {...common} title="Stop helping everyone?"
    body="This deletes your helper key. Anyone who depends on this phone needs their other helper or their words."
    primary={{ label: 'Delete my helper key', busy, onPress: () => void run(async live => { await forgetHelper(live); return { page: 'start' }; }) }} />;
  if (stage.page === 'pair' || stage.page === 'scan' || stage.page === 'restore') return (
    <RecoveryPage {...common} title={stage.page === 'pair' ? stage.first ? 'Scan the second helper' : 'Scan the first helper'
      : stage.page === 'scan' ? 'Scan their request' : 'Scan to restore'}
      body={stage.page === 'pair' ? 'Ask your helper to tap Show my helper code. Scan their phone in person.'
        : stage.page === 'restore' ? 'This will restore the test wallet key on this empty phone. Unlock to confirm.'
        : 'Only scan the phone of someone you agreed to help. Never scan a picture sent to you.'}>
      {busy ? <Body>Checking…</Body> : <PracticeScanner key={stage.page} onScan={raw => void run(async live => {
        if (stage.page === 'pair') return { page: 'compare', raw, first: stage.first, until: readInvite(raw, Date.now()).until };
        if (stage.page === 'scan') return { page: 'approve', raw, until: readRequest(raw, Date.now()).until };
        if (stage.page !== 'restore') throw new Error();
        await recoverPilot(stage.session, raw, live);
        return { page: 'done' };
      })} />}
    </RecoveryPage>
  );
  if (stage.page === 'compare' || stage.page === 'approve') return <RecoveryPage {...common} title="Do the codes match?"
    body={stage.page === 'approve' ? 'You’re giving this person access to a wallet. Check who is holding the phone and compare both codes in person.'
      : 'Check both phones. Continue only if the codes match and you trust this person.'}
    primary={{ label: stage.page === 'approve' ? 'Approve access' : stage.first ? 'Unlock and save my card' : 'Add second helper',
      busy, onPress: () => void run(async live => {
        if (stage.page === 'approve') return { page: 'reply', raw: await approve(stage.raw, live), until: stage.until };
        const { helper } = readInvite(stage.raw, Date.now());
        if (!stage.first) return { page: 'pair', first: helper };
        const card = await makeCard(stage.first, helper, live);
        if (!live()) throw new Error();
        const dir = await Directory.pickDirectoryAsync();
        const file = dir.createFile('Assert-Test-' + readPilot(card).id + '.pilot', 'application/octet-stream');
        file.write(card);
        if (await file.text() !== card) throw new Error();
        return { page: 'saved' };
      }, stage.page === 'compare' && !!stage.first) }}>
    <Body>{comparePilot(stage.raw)}</Body>
  </RecoveryPage>;
  if (stage.page === 'choose') return <RecoveryPage {...common} title="Who is here?"
    body={'Check the test wallet ID ' + maskKey(readPilot(stage.card).wallet) + '. Choose one helper. Keep the file on your phone.'}>
    <Group>{([0, 1] as const).map(index => <Choice key={index} icon={Smartphone} title={index ? 'Second helper' : 'First helper'}
      onPress={() => void run(async () => {
        const next = askHelper(stage.card, index, Date.now());
        return { page: 'ask', session: next, until: next.until };
      })} />)}</Group>
  </RecoveryPage>;
  if (stage.page === 'ask' || stage.page === 'invite' || stage.page === 'reply') {
    const raw = stage.page === 'ask' ? stage.session.request : stage.raw;
    return <RecoveryPage {...common} title={stage.page === 'ask' ? 'Ask your helper' : stage.page === 'invite' ? 'Your helper code' : 'Show your reply'}
      body={stage.page === 'ask' ? 'Ask them to tap Review a request. Compare both codes before they approve.' : 'Show this in person. The code expires in five minutes.'}
      primary={stage.page === 'ask' ? { label: 'Scan their reply', onPress: () => show({ ...stage, page: 'restore' }) } : undefined}>
      <QR value={raw} label="Test wallet recovery code" />
      {stage.page !== 'reply' && <Body>{comparePilot(raw)}</Body>}
      {stage.page !== 'ask' && <Button label="Done" onPress={reset} />}
    </RecoveryPage>;
  }
  return <RecoveryPage title={stage.page === 'done' ? 'Test wallet restored' : 'Test card saved'} art={<RecoveryArt scene="ready" />}
    body={stage.page === 'done' ? 'Your old phone can still open this wallet. Open your separate identity file to add your records.'
      : 'Store it away from your helpers. Try it on an empty test phone. Keep your 24 words safe.'}
    primary={{ label: 'Done', onPress: stage.page === 'done' ? () => { if (router.canDismiss()) router.dismissAll(); router.replace('/recovery-progress'); } : reset }} />;
}
