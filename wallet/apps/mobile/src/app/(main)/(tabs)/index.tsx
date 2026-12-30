import { homeCheck } from '@/platform/automaticBackup';
import { advice } from '@/recovery/readiness';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { shortSerial } from '@/certificate/display';
import { SampleIdentityCard } from '@/components/home/IdentityCard';
import { SetupPausedScreen } from '@/components/WalletAccess';
import { RecoveryPending } from '@/platform/recoveryJournal';
import { HomeSkeleton } from '@/components/home/HomeSkeleton';
import { CardStack } from '@/components/home/CardStack';
import { homeStep, waitForCards } from '@/identity/home';
import { setDiscreet, useDiscreet } from '@/identity/discreet';
import { Choice } from '@/recovery/RecoveryUI';
import { Group } from '@/components/Group';
import { InfoButton } from '@/components/InfoButton';
import { costInfo } from '@/flow/setupCopy';
import { Page } from '@/components/Page';
import { Button, TextButton, Title } from '@/components/ui';
import { Eye, EyeOff, LifeBuoy, ScanLine, ShieldQuestion, KeyRound, IdCard, RotateCcw } from '@/components/icons';
import { setAfterBackup, takeAfterBackup } from '@/backup/session';
import { identityIntent } from '@/platform/identityIntent';
import { useBackedUp } from '@/platform/backupGate';
import { haptic } from '@/platform/haptics';
import { clearFlow } from '@/flow/useFlowStore';
import { settlePendingQuietly, hasPendingSponsorPayment, settleSponsorPayment } from '@/flow/sponsorPayment';
import { SCAN_NOTE, SCAN_NOTE_SELF } from '@/identity/card';
import type { IssuerMode } from '@/issuer/mode';
import { currentIssuer } from '@/platform/issuerStore';
import { currentOf, useHeldCertificates } from '@/identity/useHeldCertificates';
import { ConsentRequired } from '@/platform/keyVault';
import { DEGRADED_COPY, unlockMessage } from '@/onboarding/restore';
import { withWalletSession, MarkerMissing, repairMarker } from '@/platform/wallet';

// Dev only. Required behind __DEV__ so release bundles drop the sheet and the test passports.
const TestPassportSheet: ((p: { open: boolean; onClose: () => void }) => React.JSX.Element) | null = __DEV__
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('@/dev/TestPassportSheet').TestPassportSheet
  : null;

/**
 * Home, laid out after the prototype's app/(app)/page.tsx: the identity card, the one primary
 * action, then what hangs off it. Its handles, waiting requests and activity are left out: 0.1
 * has none of them. The tab bar is (tabs)/_layout.tsx; the (main) layout has already checked
 * the backup gate.
 *
 * Certificate fields are decrypted here for the card and held in component state only.
 */
export default function Home() {
  const [prompt, setPrompt] = useState<keyof typeof advice>();
  const [resume, setResume] = useState(false);
  const [identityKey, setIdentityKey] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [missing, setMissing] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [notice, setNotice] = useState<boolean | string>(false);
  function paymentNotice() {
    return 'We couldn’t confirm the setup cost. Keep Assert installed and try again on this phone.';
  }
  const [picking, setPicking] = useState(false);
  const [issuer, setIssuer] = useState<IssuerMode>('self');
  const backedUp = useBackedUp();
  // Scanning puts an identity in this wallet: its recovery phrase is saved first.
  const hidden = useDiscreet();
  const generation = useRef(0);
  const [dismissed, dismiss] = useState<string>();

  // Bumped by "Try again": a cancelled or failed unlock is not cached, so loading again asks again.
  const [attempt, setAttempt] = useState(0);
  const listing = useHeldCertificates(attempt);
  const held = listing && listing !== 'failed' ? listing.cards : null;
  const unreadable = listing && listing !== 'failed' ? listing.unreadable : [];

  const open = useCallback((allowDegraded = false) => {
    setConsent(false);
    setMissing(false);
    const id = ++generation.current;
    void waitForCards(withWalletSession(async wallet => {
      // A late settlement must finish under the wallet that started it.
      await settlePendingQuietly(wallet);
      const pending = await hasPendingSponsorPayment().catch(paymentNotice);
      const { publicKey } = await wallet.getPublicKey({ identityKey: true });
      const restoring = await identityIntent(publicKey).then(Boolean, () => true);
      return { publicKey, pending, restoring };
    }, allowDegraded))
      .then(({ publicKey, pending, restoring }) => {
        if (generation.current !== id) return;
        setNotice(pending);
        setPaused(false);
        setResume(restoring);
        setIdentityKey(publicKey);
        setError(null);
      })
      .catch((e: unknown) => {
        if (generation.current !== id) return;
        setIdentityKey(null);
        setPaused(e instanceof RecoveryPending && !(e instanceof MarkerMissing));
        setMissing(e instanceof MarkerMissing);
        setConsent(e instanceof ConsentRequired);
        setError(e instanceof MarkerMissing ? 'Your saved wallet needs a check. Unlock it to repair setup on this phone.' :
          e instanceof ConsentRequired ? DEGRADED_COPY : unlockMessage(e));
      });
  }, []);

  useFocusEffect(useCallback(() => {
    let live = true;
    setPrompt(undefined);
    if (identityKey && held && backedUp && !error) {
      void homeCheck(identityKey, () => live).then(
        step => { if (live) setPrompt(step); },
        () => { if (live) setPrompt('incomplete'); }
      );
    }
    return () => { live = false; };
  }, [identityKey, held, backedUp, error]));

  // Back on home means the passport flow finished or was abandoned: drop its in-memory data.
  useFocusEffect(
    useCallback(() => {
      clearFlow();
      dismiss(undefined);
      setNotice(false);
      // The Settings > Testing choices may have changed while away.
      currentIssuer().then(setIssuer, () => setIssuer('self'));
      // On focus too, not only at mount: a restore can replace the wallet.
      open();
      return () => { generation.current++; setIdentityKey(null); };
    }, [open])
  );

  // Android cancels the prompt whenever the activity pauses (notification shade, a call).
  const retry = () => {
    setError(null);
    setAttempt((n) => n + 1);
    open();
  };

  const ready = identityKey !== null && held !== null && backedUp !== null;
  const current = currentOf(held);
  const startScan = useCallback(() => (TestPassportSheet !== null ? setPicking(true) : router.push('/flow/scan')), []);
  const scan = () => {
    void haptic.tap();
    if (backedUp === true) startScan();
    else { setAfterBackup('scan'); router.push('/backup'); }
  };
  const step = homeStep({ resume: resume || prompt === 'finish', pending: !!notice, backedUp: !!backedUp,
    cards: held?.length ?? 0, unreadable: unreadable.length });
  const interrupted = step === 'restore' || step === 'pending';
  const openCard = (serial: string) => router.push({ pathname: '/certificate/[serial]', params: { serial: encodeURIComponent(serial) } });
  const reminder = identityKey + '/' + prompt;
  const needsBackup = (current || prompt !== 'checkWords') && prompt && prompt !== 'current' && prompt !== 'finish' && prompt !== 'saveWords';
  // Back from a backup that "Scan a document" asked for: carry on with the scan.
  useFocusEffect(
    useCallback(() => {
      if (backedUp === true && takeAfterBackup() === 'scan') startScan();
    }, [backedUp, startScan])
  );

  if (paused) return (
    <SetupPausedScreen inTab retryOnly busy={error === null} onCheck={retry}
      secondary={{ label: 'Recovery options', onPress: () => router.push('/(onboarding)/unlock-help') }} />
  );

  return (
    <Page edges={['top']} contentContainerClassName="gap-7 px-5 pb-12 pt-4">
        {error !== null && (
          <View className="items-start">
            <Text textBreakStrategy="balanced" className="text-footnote text-destructive">{error}</Text>
            {missing && <TextButton label="Check and repair saved key" onPress={() => {
              void repairMarker().then(retry, e => setError(unlockMessage(e)));
            }} />}
            <TextButton label={consent ? 'Continue with screen lock' : 'Try again'} onPress={consent ? () => { setAttempt(n => n + 1); open(true); } : retry} />
            <TextButton label="I can’t unlock my wallet" onPress={() => router.push('/(onboarding)/unlock-help')} />
          </View>
        )}
        <View className="flex-row items-center gap-2">
          <View className="flex-1"><Title>{held && held.length > 1 ? 'My cards' : 'My ID'}</Title></View>
          {!!held?.length && <Pressable accessibilityRole="button" accessibilityLabel={hidden ? 'Show card details' : 'Hide card details'}
            className="size-11 items-center justify-center rounded-full bg-card active:opacity-70" onPress={() => void setDiscreet(!hidden)}>
            {hidden ? <EyeOff size={20} className="text-bolt" /> : <Eye size={20} className="text-bolt" />}
          </Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel="Help" className="size-11 items-center justify-center rounded-full bg-card active:opacity-70"
            onPress={() => router.push('/help')}><LifeBuoy size={20} className="text-bolt" /></Pressable>
        </View>
        {ready && step === 'restore' && <Button size="lg" label="Finish restoring your ID" onPress={() => router.push('/identity-file')} />}
        {ready && step === 'pending' && <View className="gap-1 rounded-3xl bg-card px-4 pb-3 pt-2">
          <View className="flex-row items-center">
            <Text className="flex-1 text-body font-semibold text-foreground">Check your ID setup</Text>
            <InfoButton {...costInfo} />
          </View>
          <Text className="text-callout text-muted-foreground">{typeof notice === 'string' ? notice : 'We’re still checking if the service covered setup. You can check again without scanning your passport.'}</Text>
          <Button size="lg" busy={retrying} disabled={retrying} label={retrying ? 'Checking…' : 'Check again'} onPress={async () => {
            if (retrying) return;
            setRetrying(true);
            try {
              await withWalletSession(async wallet => {
                await settleSponsorPayment(wallet);
                setNotice(await hasPendingSponsorPayment());
              });
            } catch { setNotice(paymentNotice()); } finally { setRetrying(false); }
          }} />
        </View>}

        {!ready && !error && (listing === 'failed' ? <View className="gap-3 rounded-3xl bg-card p-5">
          <Text accessibilityRole="alert" className="text-body font-semibold text-foreground">We couldn’t load your cards</Text>
          <Text className="text-callout text-muted-foreground">Try again on this phone. If it keeps happening, check your backup.</Text>
          <Button label="Try again" onPress={retry} />
          <TextButton label="Recovery options" onPress={() => router.push('/recovery-progress')} />
        </View> : <HomeSkeleton />)}

        {ready && !interrupted && !current && !unreadable.length && <>
          <SampleIdentityCard />
          <View className="gap-3">
            <View className="flex-row items-center gap-2">
              {[true, !!backedUp].map((active, i) => <View key={i} className={`h-1 flex-1 rounded-full ${active ? 'bg-bolt' : 'bg-border'}`} />)}
            </View>
            <Text className="text-caption font-semibold uppercase tracking-widest text-bolt">Step {backedUp ? 2 : 1} of 2</Text>
            <Text className="font-heading text-title text-foreground">{backedUp ? 'Add your passport' : 'Protect your wallet'}</Text>
            <Text className="text-body text-muted-foreground">{backedUp ? issuer === 'certifier' ? SCAN_NOTE : SCAN_NOTE_SELF :
              'Write down your 24 words so you can open this wallet on another phone. Next, add your passport.'}</Text>
            <Button size="lg" label={backedUp ? 'Scan my passport' : 'Save my 24 words'} onPress={() => {
              if (backedUp) scan();
              else { setAfterBackup(null); router.push('/backup'); }
            }} />
          </View>
        </>}

        {ready && held && current && <>
          <CardStack cards={held} open={openCard} hidden={hidden} />
          {hidden && <TextButton label="Show card details" onPress={() => void setDiscreet(false)} />}
          {!interrupted && !hidden && <Text className="-mt-3 text-center text-footnote text-muted-foreground">Tap a card for details or its badge to see what was checked.</Text>}
        </>}
        {ready && unreadable.map(serial => <View key={serial} className="gap-2 rounded-3xl bg-card p-4">
          <Text accessibilityRole="alert" className="text-body font-semibold text-foreground">Couldn’t open this card{hidden ? '' : ' · ' + shortSerial(serial)}</Text>
          <Text className="text-callout text-muted-foreground">The card is still here. Try again or check your saved ID file.</Text>
          <Button variant="secondary" label="Try again" onPress={retry} />
          <TextButton label="Check ID file" onPress={() => router.push('/identity-file')} />
        </View>)}
        {ready && !interrupted && needsBackup && prompt && dismissed !== reminder && <View className="gap-1 rounded-3xl bg-card">
          <Choice icon={KeyRound} title={advice[prompt]} onPress={() => router.push(prompt === 'folder' ? '/automatic-copies' : '/recovery-progress')} />
          {prompt !== 'incomplete' && <TextButton tone="quiet" label="Remind me later" onPress={() => dismiss(reminder)} />}
        </View>}
        {ready && <Group>
          {current && !interrupted && <Choice icon={ScanLine} title="Add another passport" onPress={scan} />}
          <Choice icon={RotateCcw} title="Recovery" onPress={() => router.push('/recovery-progress')} />
          <Choice icon={IdCard} title="Use a card" detail="Live checks and examples" onPress={() => router.push('/share')} />
          <Choice icon={ShieldQuestion} title="Privacy" onPress={() => router.push('/privacy')} />
        </Group>}

        {/* Dev builds show the identity key on screen (never logged) for the relaunch check in docs/release-0.1-checklist.md. */}
        {__DEV__ && !hidden && identityKey !== null && (
          <Text selectable className="px-1 text-caption text-muted-foreground">
            Identity key: {identityKey}
          </Text>
        )}
      {TestPassportSheet !== null && <TestPassportSheet open={picking} onClose={() => setPicking(false)} />}
    </Page>
  );
}
