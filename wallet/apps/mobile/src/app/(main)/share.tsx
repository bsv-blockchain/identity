import { router, useFocusEffect } from 'expo-router';
import { useState, useCallback, useRef } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import type { WalletInterface } from '@bsv/sdk';
import { listPassportCertificates } from '@/certificate/decrypt';
import { shortSerial } from '@/certificate/display';
import { Group } from '@/components/Group';
import { BadgeCheck, EyeOff, IdCard, ListChecks, PlayCircle, ScanLine, ShieldCheck, Smartphone } from '@/components/icons';
import { Body, Spinner } from '@/components/ui';
import { chain } from '@/config';
import { serviceAuth } from '@/flow/setupCheck';
import type { Held } from '@/identity/home';
import { useHeldCertificates } from '@/identity/useHeldCertificates';
import type { Certifier } from '@/issuer/certifierChoice';
import { loadCertifier, requireCertifier } from '@/platform/certifierStore';
import { withIdentityRecords, withWalletSession } from '@/platform/wallet';
import { PracticeScanner, QR } from '@/recovery/PracticeVisuals';
import { RecoveryArt } from '@/recovery/RecoveryArt';
import { Choice, RecoveryPage, Tip } from '@/recovery/RecoveryUI';
import { history, type Decision, labels } from '@/sharing/history';
import { eligible, exchange, readRequest, requestCode, type Request } from '@/sharing/request';

type Stage = 'home' | 'demo' | 'choose' | 'scan' | 'review' | 'create' | 'pending';
const waiting = 'Waiting for the other phone to approve.';
const code = (id: string) => id.slice(0, 8).toUpperCase();

export default function Share() {
  const [stage, go] = useState<Stage>('home');
  const [extra, setExtra] = useState(false);
  const [service, configure] = useState<Certifier | null>();
  const [card, select] = useState<Held>();
  const [id, identify] = useState('');
  const [message, report] = useState('');
  const [receipt, finish] = useState<Decision>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const reset = useCallback(() => {
    go('home'); setExtra(false); select(undefined); identify(''); report(''); finish(undefined);
  }, []);
  const session = usePrivateScreen(reset);
  useFocusEffect(useCallback(() => {
    let live = true;
    void loadCertifier().then(value => { if (live) configure(value); }, () => { if (live) configure(null); });
    return () => { live = false; configure(undefined); };
  }, []));
  const host = service && new URL(service.url).hostname;

  async function record(decision: Decision, reference?: string) {
    const active = session();
    finish(decision);
    report('');
    try { await history({ decision, id: reference }); }
    catch { if (active()) report('Couldn’t save this receipt on your phone.'); }
  }

  async function send(request: Request) {
    if (running.current || !service) return;
    const active = session();
    running.current = true;
    setBusy(true);
    report('');
    let attempted = false;
    try {
      const run = async (wallet: WalletInterface, live: () => boolean) => {
        const current = await requireCertifier();
        if (service.url !== current.url || service.identityKey !== current.identityKey) throw new Error();
        if (request.action === 'confirm') {
          const { publicKey } = await wallet.getPublicKey({ identityKey: true });
          const held = (await listPassportCertificates(wallet)).find(c => c.serialNumber === request.serial);
          if (!card || !eligible(card) || card.serial !== request.serial || !held ||
              held.subject !== publicKey || held.certifier !== current.identityKey || held.certifier === publicKey) throw new Error();
        }
        if (!live()) throw new Error();
        attempted = true;
        return exchange(serviceAuth(wallet, current), current, chain(), request);
      };
      const result = request.action === 'confirm'
        ? await withIdentityRecords('Approve one card check', active, (wallet, _db, live) => run(wallet, live))
        : await withWalletSession(wallet => run(wallet, active));
      if (!active()) return;
      if (request.action === 'create') { identify(result.id); go('pending'); }
      else if (request.action === 'cancel') reset();
      else if (request.action === 'confirm') await record('approved', result.id);
      else if (result.state === 'confirmed') await record('received', result.id);
      else report(waiting);
    } catch {
      if (!active()) return;
      if (request.action === 'confirm') {
        if (attempted) await record('uncertain', id);
        else report('No answer sent. Unlock to approve or decline this request.');
      }
      else report(request.action === 'create' ? 'The service couldn’t start a check. It may not support this yet.'
        : 'No result. The request may have ended or the service may be offline. Codes expire in two minutes.');
    } finally { running.current = false; setBusy(false); }
  }
  const note = message ? <Text accessibilityLiveRegion="polite" className="text-center text-callout text-foreground">{message}</Text> : null;
  const back = () => { if (!running.current) reset(); };
  const practice = stage === 'demo';
  if (receipt) {
    const declined = receipt === 'declined' || receipt === 'refused';
    const description = declined ? 'You declined. No answer was sent.'
      : practice ? 'Example Cinema would see “Over 18”' + (receipt === 'extra' ? ' and “Canadian”' : '') + '. No data was sent.'
      : receipt === 'uncertain' ? 'The other phone may still get a result. Check with them before trying again.'
      : receipt === 'received' ? 'The issuer reports a card with no pause for the responding wallet. This doesn’t identify the person, check their age or confirm the passport is current.'
      : 'The other wallet can check the answer once. It won’t see your name, age, card number or photo.';
    return <RecoveryPage guide practice={practice} title={labels[receipt]} body={description}
      art={receipt !== 'uncertain' && !declined ? <RecoveryArt scene="complete" /> : undefined}
      back={back} primary={{ label: 'Done', onPress: back }} secondary={{ label: 'Sharing history', onPress: () => router.push('/sharing-history') }}>
      {!practice && <Body tone="muted">Request {code(id)} · {host}</Body>}
      {note}
    </RecoveryPage>;
  }
  if (practice) return <RecoveryPage practice title="Are you over 18?" body="Example Cinema wants to check your age. This example uses made-up details." back={back}
    primary={{ label: extra ? 'Share both answers' : 'Share age confirmation', onPress: () => void record(extra ? 'extra' : 'age') }}
    secondary={{ label: 'Decline', onPress: () => void record('declined') }}>
    <View className="gap-5 rounded-3xl bg-card p-5">
      <Tip icon={BadgeCheck} title="Over 18 · Yes" body="Required for this example" />
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: extra }} accessibilityLabel="Include Canadian nationality"
        onPress={() => setExtra(v => !v)} className="min-h-12 flex-row items-center gap-2">
        <View className="flex-1"><Body>Canadian</Body><Body tone="muted">Nationality · Optional</Body></View>
        <View pointerEvents="none"><Switch accessible={false} value={extra} trackColor={{ true: '#0644ff' }} thumbColor="#ffffff" /></View>
      </Pressable>
    </View>
    <Tip icon={EyeOff} title="Stays private" body="Birthday, passport number, address and photo" />
  </RecoveryPage>;
  if (stage === 'choose') return <ChooseCard back={back} choose={item => { select(item); go('scan'); }} />;
  if (stage === 'scan' && service) return <RecoveryPage title="Scan their request" body="Use the code on the other phone. You’ll review it before anything is sent." back={back}
    secondary={message ? { label: 'Scan again', onPress: () => report('') } : undefined}>
    {message ? note : <PracticeScanner onScan={raw => {
      const request = readRequest(raw, chain(), service);
      if (!request) { report('Use an Assert request from the same verification service.'); return; }
      identify(request); go('review');
    }} />}
  </RecoveryPage>;
  if (stage === 'review' && card) return <RecoveryPage title="Show card status?" back={back}
    body="Compare the code with the other phone in person. Assert can’t tell who owns that wallet."
    primary={{ label: 'Unlock and approve', busy, onPress: () => void send({ action: 'confirm', id, serial: card.serial }) }}
    secondary={{ label: 'Decline', disabled: busy, onPress: () => void record('refused', id) }}>
    <View className="gap-4 rounded-3xl bg-card p-5">
      <Tip icon={Smartphone} title={'Other wallet · ' + code(id)} body="It only sees if the issuer confirms a card with no pause. It can save the result." />
      <Tip icon={ShieldCheck} title={host!} body={'The issuer sees both wallet IDs and your card number · ' + shortSerial(card.serial) + '.'} />
    </View>{note}
  </RecoveryPage>;
  if (stage === 'create') return <RecoveryPage title="Request a card check" back={back}
    body={'Ask ' + host + ' to confirm a card with no pause. The issuer sees both wallet IDs. The other phone gets a one-time request code.'}
    primary={{ label: 'Create QR code', busy, onPress: () => void send({ action: 'create' }) }}>
    <Tip icon={ShieldCheck} title="Status only" body="This doesn’t check age, passport expiry or who’s holding the phone. Only show your code to the person you’re checking." />{note}
  </RecoveryPage>;
  if (stage === 'pending' && service) return <RecoveryPage title={'Compare ' + code(id)} guide
    body="Ask the other person to scan and compare the code. Check the result after they approve. This code lasts two minutes."
    back={() => { if (!busy) void send({ action: 'cancel', id }); }}
    primary={{ label: 'Check result', busy, onPress: () => void send({ action: 'redeem', id }) }}
    secondary={{ label: message && message !== waiting ? 'Leave request' : 'Cancel request', disabled: busy, onPress: message && message !== waiting ? back : () => void send({ action: 'cancel', id }) }}>
    <QR value={requestCode(chain(), service, id)} label={'One-time card request ' + code(id)} />{note}
  </RecoveryPage>;
  return <RecoveryPage title="Use a card" art={service ? <RecoveryArt scene="phones" /> : <RecoveryArt scene="helpers" />} body="You decide what to show, one request at a time.">
    {service === undefined ? <Spinner /> : service ? <Group title={'Live checks · ' + host}>
      <Choice icon={ScanLine} title="Show my card status" detail="Scan a request from another phone" onPress={() => go('choose')} />
      <Choice icon={ShieldCheck} title="Check someone’s card" detail="Create a one-time request" onPress={() => go('create')} />
    </Group> : <Tip icon={ShieldCheck} title="Live checks unavailable" body="Both phones need the same verification service. You can still try a sample request." />}
    <Group title="Explore">
      <Choice icon={PlayCircle} title="Try an age check" detail="Practice with made-up details" onPress={() => go('demo')} />
      <Choice icon={IdCard} title="Other providers" detail="Preview" onPress={() => router.push('/previews/providers')} />
    </Group>
    <Group><Choice icon={ListChecks} title="Sharing history" onPress={() => router.push('/sharing-history')} /></Group>
  </RecoveryPage>;
}

function ChooseCard({ choose, back }: { choose: (item: Held) => void; back: () => void }) {
  const [attempt, retry] = useState(0);
  const listing = useHeldCertificates(attempt);
  const cards = listing && listing !== 'failed' ? listing.cards.filter(c => eligible(c)) : [];
  return <RecoveryPage title="Choose a card" body="Use a current passport card issued by your selected service." back={back}
    secondary={listing === 'failed' ? { label: 'Try again', onPress: () => retry(n => n + 1) } : undefined}>
    {!listing ? <Spinner /> : listing === 'failed' ? <Body>Couldn’t read this wallet.</Body> :
      cards.length ? <Group>{cards.map(item => <Choice key={item.serial} title={item.card.document} icon={IdCard}
        detail={item.issuer + ' · ' + shortSerial(item.serial)} onPress={() => choose(item)} />)}</Group> :
        <Body tone="muted">No eligible cards here. Check your card’s issuer, status and expiry on Home.</Body>}
  </RecoveryPage>;
}
