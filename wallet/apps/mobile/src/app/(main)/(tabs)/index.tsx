import { homeCheck } from '@/platform/automaticBackup';
import { advice } from '@/recovery/readiness';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { shortSerial } from '@/certificate/display';
import { IdentityCard, SampleIdentityCard } from '@/components/home/IdentityCard';
import { SetupPausedScreen } from '@/components/WalletAccess';
import { RecoveryPending } from '@/platform/recoveryJournal';
import { HomeSkeleton } from '@/components/home/HomeSkeleton';
import { SetupChecklist } from '@/components/home/SetupChecklist';
import { InfoButton } from '@/components/InfoButton';
import { costInfo } from '@/flow/setupCopy';
import { Sheet } from '@/components/Sheet';
import { Page } from '@/components/Page';
import { Button, TextButton } from '@/components/ui';
import { ChevronRight, IdCard, LifeBuoy, ScanLine } from '@/components/icons';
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
import { PREVIEWS } from '@/previews/content';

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
  const [askBackup, setAskBackup] = useState(false);

  // Bumped by "Try again": a cancelled or failed unlock is not cached, so loading again asks again.
  const [attempt, setAttempt] = useState(0);
  const held = useHeldCertificates(attempt);

  const open = useCallback((allowDegraded = false) => {
    setConsent(false);
    setMissing(false);
    withWalletSession(async wallet => {
      // A late settlement must finish under the wallet that started it.
      await settlePendingQuietly(wallet);
      setNotice(await hasPendingSponsorPayment().catch(paymentNotice));
      return wallet.getPublicKey({ identityKey: true });
    }, allowDegraded)
      .then(({ publicKey }) => {
        setPaused(false);
        setIdentityKey(publicKey);
        setError(null);
      })
      .catch((e: unknown) => {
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
    setResume(false);
    if (identityKey) {
      identityIntent(identityKey).then(intent => { if (live) setResume(!!intent); }, () => { if (live) setResume(true); });
    }
    return () => { live = false; };
  }, [identityKey]));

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
      setNotice(false);
      // The Settings > Testing choices may have changed while away.
      currentIssuer().then(setIssuer, () => setIssuer('self'));
      // On focus too, not only at mount: a restore can replace the wallet.
      open();
    }, [open])
  );

  // Android cancels the prompt whenever the activity pauses (notification shade, a call).
  const retry = () => {
    setError(null);
    setAttempt((n) => n + 1);
    open();
  };

  const ready = identityKey !== null && held !== null && backedUp !== null;
  // With more than one certificate (dev reruns) the card shows one and Documents lists them all.
  const current = currentOf(held);
  const startScan = useCallback(() => (TestPassportSheet !== null ? setPicking(true) : router.push('/flow/scan')), []);
  const scan = () => {
    void haptic.tap();
    if (backedUp === true) startScan();
    else setAskBackup(true);
  };
  const backUp = (after: 'scan' | null) => {
    setAskBackup(false);
    setAfterBackup(after);
    router.push('/backup');
  };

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
            <TextButton label={consent ? 'Continue with screen lock' : 'Try again'} onPress={consent ? () => open(true) : retry} />
            <TextButton label="I can’t unlock my wallet" onPress={() => router.push('/(onboarding)/unlock-help')} />
          </View>
        )}
        {resume && ready && <Button variant="secondary" label="Finish restoring your ID" onPress={() => router.push('/identity-file')} />}
        {notice && <View className="gap-1 rounded-3xl bg-card px-4 pb-3 pt-2">
          <View className="flex-row items-center">
            <Text className="flex-1 text-body font-semibold text-foreground">Check your ID setup</Text>
            <InfoButton {...costInfo} />
          </View>
          <Text className="text-callout text-muted-foreground">{typeof notice === 'string' ? notice : 'We’re still checking if the service covered setup. You can check again without scanning your passport.'}</Text>
          <TextButton disabled={retrying} label={retrying ? 'Checking…' : 'Check again'} onPress={async () => {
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

        {/* Listing decrypts each certificate through the wallet's storage. The skeleton has the
            page's shape, so nothing jumps when it fills in. */}
        {!ready && error === null && <HomeSkeleton />}

        {ready && (current === null ? <SampleIdentityCard /> : <IdentityCard card={current.card} photo={current.photo} />)}

        {ready && !resume && prompt && prompt !== 'current' && <Button variant="secondary" label={advice[prompt]}
          onPress={() => router.push(prompt === 'folder' ? '/automatic-copies' : '/recovery-progress')} />}
        {ready && <SetupChecklist backedUp={backedUp === true} scanned={current !== null} onBackUp={() => backUp(null)} onScan={scan} />}

        {ready && (
          <View className="gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={scan}
              className={
                current === null
                  ? 'h-[52px] flex-row items-center justify-center gap-2 rounded-full bg-bolt active:opacity-90'
                  : 'h-[52px] flex-row items-center justify-center gap-2 rounded-full border border-border bg-card active:bg-secondary'
              }
            >
              <ScanLine className={current === null ? 'text-bolt-foreground' : 'text-foreground'} size={18} />
              <Text textBreakStrategy="balanced" className={current === null ? 'text-body font-semibold text-bolt-foreground' : 'text-body font-semibold text-foreground'}>
                {current === null ? 'Scan a document' : 'Scan another document'}
              </Text>
            </Pressable>
            {current === null && (
              <Text textBreakStrategy="balanced" className="px-4 pt-1 text-center text-footnote text-muted-foreground">{issuer === 'certifier' ? SCAN_NOTE : SCAN_NOTE_SELF}</Text>
            )}
          </View>
        )}

        {held !== null && held.length > 0 && (
          <View className="gap-2">
            <SectionHeader title="Documents" />
            {[...held].reverse().map(({ serial, card }) => (
              <Pressable
                key={serial}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/certificate/[serial]', params: { serial: encodeURIComponent(serial) } })}
                className="flex-row items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 active:bg-secondary"
              >
                <View className="size-8 items-center justify-center rounded-lg bg-secondary">
                  <IdCard className="text-foreground" size={16} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-callout font-medium text-foreground" numberOfLines={1}>
                    {card.document} certificate{card.warning ? ', ' + card.warning : card.issuerUnchecked ? ', issuer unchecked' : card.selfSigned ? ', self-signed' : ''}
                  </Text>
                  <Text className="text-caption text-muted-foreground" numberOfLines={1}>
                    {shortSerial(serial)}
                  </Text>
                </View>
                <ChevronRight className="text-muted-foreground" size={16} />
              </Pressable>
            ))}
          </View>
        )}

        <View className="gap-2">
          <SectionHeader title="Coming later" />
          {PREVIEWS.map((p) => (
            <Pressable
              key={p.key}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/previews/[key]', params: { key: p.key } })}
              className="flex-row items-center gap-3 rounded-2xl border border-dashed border-border px-4 py-3 active:bg-secondary/40"
            >
              <Text textBreakStrategy="balanced" className="min-w-0 flex-1 text-footnote font-medium text-muted-foreground">{p.title}</Text>
              <ChevronRight className="text-muted-foreground" size={16} />
            </Pressable>
          ))}
        </View>

        {/* Dev builds show the identity key on screen (never logged) for the relaunch check in docs/release-0.1-checklist.md. */}
        {__DEV__ && identityKey !== null && (
          <Text selectable className="px-1 text-caption text-muted-foreground">
            Identity key: {identityKey}
          </Text>
        )}
      {TestPassportSheet !== null && <TestPassportSheet open={picking} onClose={() => setPicking(false)} />}
      <Sheet
        open={askBackup}
        onClose={() => setAskBackup(false)}
        icon={
          <View className="size-12 items-center justify-center rounded-2xl bg-secondary">
            <LifeBuoy className="text-foreground" size={22} />
          </View>
        }
        title="Save your recovery phrase first"
        body="Scanning a passport puts your identity in this wallet. Save its recovery phrase first, so you can get it back if you lose this phone."
      >
        <Button size="lg" label="Save recovery phrase" onPress={() => backUp('scan')} />
        <TextButton tone="quiet" label="Not now" onPress={() => setAskBackup(false)} />
      </Sheet>
    </Page>
  );
}

function SectionHeader({ title }: { title: string }) {
  return (
    <View className="px-1">
      <Text textBreakStrategy="balanced" className="font-heading text-headline font-semibold text-foreground">{title}</Text>
    </View>
  );
}
