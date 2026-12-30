import {
  NfcPassportReaderErrorCode,
  addNfcStateChangedListener,
  addTagDiscoveredListener,
  isNfcEnabled,
  isNfcSupported,
  openNfcSettings,
  readPassport,
  stopReading,
} from 'expo-nfc-passport-reader';
import { Redirect, router } from 'expo-router';
import { certifierClaims, readerErrorMessage, type ReaderRetry } from 'identity-core';
import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { Body, Button, Card, Label, Screen, TextButton } from '@/components/ui';
import { FACE_OUTCOME, documentCells, type CheckStatus } from '@/certificate/detail';
import { StatusCard } from '@/components/StatusCard';
import { FlowSteps } from '@/components/flow/FlowSteps';
import { HoldPhoneArt } from '@/components/flow/HoldPhoneArt';
import { OnboardingStep } from '@/components/OnboardingStep';
import { failureHelp, holdTips, type ReaderCode } from '@/flow/chipHelp';
import { haptic } from '@/platform/haptics';
import { DocumentGrid } from '@/components/DocumentGrid';
import { Portrait } from '@/components/home/IdentityCard';
import { Illustration } from '@/components/welcome/slides';
import { Details } from '@/components/Section';
import { IdCard } from '@/components/icons';
import { chipVerdict, type ChipVerdict } from '@/flow/chipVerdict';
import { exitFlow } from '@/flow/exitFlow';
import { masterListPath } from '@/flow/masterList';
import { setFlow, useFlowStore, type FlowState } from '@/flow/useFlowStore';
import { PHOTO_NOTE, PHOTO_QUESTION, cardFromFields } from '@/identity/card';
import { loadPhotoChoice, savePhotoChoice, type PhotoChoice } from '@/identity/photoChoice';
import { faceCheckEnabled } from '@/config';
import { InfoButton } from '@/components/InfoButton';
import { costInfo } from '@/flow/setupCopy';
import { certifierLabel, type Certifier } from '@/issuer/certifierChoice';
import type { IssuerMode } from '@/issuer/mode';
import { loadCertifier } from '@/platform/certifierStore';
import { currentIssuer } from '@/platform/issuerStore';
import { readerToCore } from '@/platform/readerErrorCode.check';

/** What Continue does with the read. `host` names the certifier set in Settings. */
function disclosure(issuer: IssuerMode, host: string | null): string {
  return issuer === 'certifier'
    ? `We’ll send the code lines on your passport, including your name, passport number and date of birth, plus the chip’s signed data to ${host ?? 'the address set in Settings'}.`
    : 'Your wallet signs and encrypts the certificate here. Your passport details stay on this phone.';
}

const CODES = new Set<string>(Object.values(NfcPassportReaderErrorCode));

function readerError(e: unknown): { title: string; retry: ReaderRetry; code: ReaderCode } {
  const raw = (e as { code?: unknown } | null)?.code;
  const code: ReaderCode = typeof raw === 'string' && CODES.has(raw) ? (readerToCore(raw as NfcPassportReaderErrorCode) as ReaderCode) : 'READ_FAILED';
  return { ...readerErrorMessage(code), code };
}

export default function Chip() {
  const { bacKey, read, faceCheck } = useFlowStore();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<{ title: string; retry: ReaderRetry; code: ReaderCode } | null>(null);
  // Settings > Testing decides who issues the certificate; read once when the screen opens.
  const [issuer, setIssuer] = useState<IssuerMode | null>(null);
  const [service, setService] = useState<Certifier | null>(null);
  // Whether to read the photo for the card (asked once; undefined while loading, null if not asked yet).
  const [photo, setPhoto] = useState<PhotoChoice | null | undefined>(undefined);
  // Android: whether NFC is on (iOS has no switch), and whether the chip has been found during a read.
  const [nfc, setNfc] = useState<'on' | 'off' | 'unsupported' | 'unknown'>('unknown');
  const [checkingNfc, setCheckingNfc] = useState(Platform.OS === 'android');
  const [found, setFound] = useState(false);
  const [searching, setSearching] = useState(false);
  const [failures, setFailures] = useState(0);
  useEffect(() => {
    if (!reading || found || Platform.OS !== 'android') return;
    const hint = setTimeout(() => setSearching(true), 6500);
    return () => clearTimeout(hint);
  }, [reading, found]);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [choiceError, setChoiceError] = useState(false);

  async function choosePhoto(choice: PhotoChoice) {
    if (savingPhoto) return;
    setSavingPhoto(true);
    setChoiceError(false);
    try {
      await savePhotoChoice(choice);
      setPhoto(choice);
    } catch { setChoiceError(true); }
    finally { setSavingPhoto(false); }
  }

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    // No NFC at all (some phones, emulators) is not the same as NFC switched off.
    isNfcSupported()
      .then((ok) => (ok ? isNfcEnabled().then((on) => setNfc(on ? 'on' : 'off')) : setNfc('unsupported')))
      .catch(() => undefined)
      .finally(() => setCheckingNfc(false));
    const state = addNfcStateChangedListener(({ state }) => {
      setNfc(state);
      if (state === 'on') setError((e) => (e?.code === 'NFC_DISABLED' ? null : e));
    });
    const tag = addTagDiscoveredListener(() => {
      setFound(true);
      void haptic.tap();
    });
    return () => {
      state.remove();
      tag.remove();
    };
  }, []);

  useEffect(() => {
    loadPhotoChoice().then(setPhoto, () => setPhoto(null));
    currentIssuer().then(setIssuer, () => setIssuer('self'));
    loadCertifier().then(setService, () => setService(null));
  }, []);

  if (bacKey === null) return <Redirect href="/flow/scan" />;

  async function start() {
    if (bacKey === null || reading) return;
    setSearching(false);
    setReading(true);
    setFound(false);
    setError(null);
    try {
      const path = await masterListPath();
      const result = await readPassport({
        bacKey,
        // The photo is read only if the holder chose to keep it on their card.
        includeImages: photo === 'keep',
        ...(path !== undefined ? { masterListPath: path } : {}),
      });
      void haptic.success();
      setFlow({ read: result, sponsored: null });
    } catch (e) {
      const err = readerError(e);
      // Cancelling is not a failure: back to the start, without an error.
      if (err.code === 'USER_CANCELED') return;
      void haptic.error();
      setFailures(n => n + 1);
      setError(err);
    } finally {
      setReading(false);
    }
  }

  if (read !== null) {
    const verdict = chipVerdict(read.verification);
    // What the certificate will hold: names from the MRZ, as both issuers take them.
    const claims = certifierClaims(read);
    const card = cardFromFields(claims);
    return (
      <Screen toolbar={<View className="flex-1"><FlowSteps current={2} /></View>} title="Passport read">

        {/* who, after the prototype's assertion-result.tsx header */}
        <Card row>
          <View className="min-w-0 flex-1">
            <Text textBreakStrategy="balanced" className="font-heading text-title font-semibold uppercase text-foreground">{card.name}</Text>
            <Text textBreakStrategy="balanced" className="mt-1 text-footnote text-muted-foreground">
              {card.goodUntil === null ? card.document : `${card.document}, good until ${card.goodUntil}`}
            </Text>
          </View>
          {read.originalFacePhoto !== undefined ? (
            <Portrait photo={read.originalFacePhoto} className="aspect-[3/4] w-24 rounded-xl border border-border" />
          ) : (
            <View className="aspect-[3/4] w-24 items-center justify-center rounded-xl bg-secondary">
              <Text textBreakStrategy="balanced" className="font-heading text-display font-semibold text-muted-foreground">{card.initials}</Text>
            </View>
          )}
        </Card>

        <VerdictCard verdict={verdict} issuer={issuer} />

        <Details icon={IdCard} title="Review passport details">
          <DocumentGrid cells={documentCells(claims)} />
          <Text className="px-1 text-caption text-muted-foreground">
            As stored on your passport&apos;s chip. Long names can be shortened there, as on the photo page&apos;s code lines.
          </Text>
        </Details>

        {verdict.canContinue && !(verdict.kind === 'not-checked' && issuer === 'self') ? (
          issuer !== null && (
            <>
              <Card>
                <Label>When you continue</Label>
                <Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">{disclosure(issuer, service && certifierLabel(service))}</Text>
                {read.originalFacePhoto !== undefined && <Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">{PHOTO_NOTE}</Text>}
                {issuer === 'certifier' && <>
                  <Text className="text-footnote text-foreground">The service must cover the cost of a new ID. You won’t be asked to pay.</Text>
                  <InfoButton showTitle title="What stays on my phone?" body="Your photo and recovery words stay here. The service keeps your wallet ID, card number and request status. Your digital ID is public. Your passport details aren’t published with it." />
                  <InfoButton showTitle {...costInfo} />
                </>}
              </Card>
              {faceCheckEnabled() && read.originalFacePhoto !== undefined && <FaceCheckEntry result={faceCheck} />}
              {issuer === 'certifier' ? service ? (
                <Button label="Send for verification" onPress={() => {
                  setFlow({ service, paymentKey: undefined, sponsored: null, did: null });
                  router.push('/flow/verifying');
                }} />
              ) : <Body tone="error">We can’t find the verification service. Check your settings and try again.</Body>
                : <Button label="Sign on this phone" onPress={() => router.push('/flow/self-signed')} />}
            </>
          )
        ) : (
          <Button label="Read the chip again" onPress={() => setFlow({ read: null, sponsored: null })} />
        )}
        <TextButton label="Cancel" onPress={exitFlow} />
      </Screen>
    );
  }

  const os = Platform.OS;
  const help = error !== null ? failureHelp(error.code, os) : null;
  const nfcOff = nfc === 'off' || error?.code === 'NFC_DISABLED';
  const noNfc = nfc === 'unsupported' || error?.code === 'NFC_UNSUPPORTED';

  if (noNfc || (nfcOff && os === 'android')) {
    return <OnboardingStep icon={IdCard} back={false} progress={<FlowSteps current={1} />}
      art={<Illustration scene="check" compact />}
      title={noNfc ? 'This phone can’t read chips' : 'Turn on NFC'}
      body={noNfc ? 'You need a phone with NFC to read your passport. You can still use the rest of your wallet.'
        : 'Your phone uses NFC to read the passport chip. Turn it on in Settings, then come back here.'}
      primary={noNfc ? { label: 'Back to Identity', onPress: exitFlow }
        : { label: 'Open NFC settings', onPress: () => void openNfcSettings() }}
      secondary={noNfc ? undefined : { label: 'Cancel', onPress: exitFlow }} />;
  }

  if (checkingNfc || photo === undefined || issuer === null) {
    return <OnboardingStep icon={IdCard} back={false} progress={<FlowSteps current={1} />}
      title="Getting ready" body="Checking your phone and passport settings…"
      secondary={{ label: 'Cancel', onPress: exitFlow }} />;
  }

  if (photo === null) {
    return <OnboardingStep icon={IdCard} progress={<FlowSteps current={1} />}
      art={<Illustration scene="cards" compact />}
      title="Keep your passport photo?"
      body={PHOTO_QUESTION}
      primary={{ label: 'Keep photo on this phone', disabled: savingPhoto, onPress: () => void choosePhoto('keep') }}
      secondary={{ label: 'Skip the photo', disabled: savingPhoto, onPress: () => void choosePhoto('skip') }}>
      {choiceError && <Body tone="error">Couldn’t save your choice. Try again.</Body>}
    </OnboardingStep>;
  }

  const placement = os === 'ios' ? 'Hold the top of your iPhone against the middle of the front cover.'
    : 'Lay the back of your phone flat on the middle of the front cover.';
  return (
    <OnboardingStep icon={IdCard} progress={<FlowSteps current={1} />} back={false}
      art={<HoldPhoneArt reading={reading} searching={reading && searching && !found} />}
      title={reading ? (found ? 'Chip found' : os === 'ios' ? 'Reading your passport' : 'Looking for the chip') : error?.title ?? 'Read the passport chip'}
      body={reading ? found ? 'Keep still while we read your passport.' : searching ? 'Slide your phone slowly across the cover. Stop as soon as you feel a vibration.' : placement : help ?? 'Close your passport. ' + placement}
      info={{ title: 'How to hold your phone', body: holdTips(os).join('\n\n') }}
      primary={error === null || error.retry === 'chip'
          ? { label: reading ? 'Reading…' : error ? 'Try again' : 'Start reading', onPress: () => void start(), disabled: reading }
          : error.retry === 'scan'
            ? { label: 'Scan your document again', onPress: () => router.replace('/flow/scan') }
            : undefined}
      secondary={{ label: 'Cancel', onPress: () => (reading ? stopReading() : exitFlow()) }}
    >
      {!!error && failures >= 2 && <Button variant="secondary" label="Get scanning help" onPress={() => router.push('/help')} />}
      {!reading && !error && <Text className="text-center text-footnote text-muted-foreground">Remove the phone case and keep both still until the read finishes.</Text>}
    </OnboardingStep>
  );
}

/** The phone's own Passive Authentication verdict, as one status line. */
function VerdictCard({ verdict, issuer }: { verdict: ChipVerdict; issuer: IssuerMode | null }) {
  const [status, text]: [CheckStatus, string] =
    verdict.kind === 'issuer-confirmed'
      ? ['pass', 'This phone confirmed the country that issued your passport.']
      : verdict.kind === 'issuer-unknown'
        ? [
            'notChecked',
            issuer === 'certifier'
              ? "This phone couldn't establish who issued your passport. The verification service will check it next."
              : "This phone couldn't establish who issued your passport. A self-signed certificate records only what was read.",
          ]
        : verdict.kind === 'not-checked'
          ? [
              'notChecked',
              issuer === 'certifier'
                ? "This phone couldn't check your chip's signature. The verification service will check it next."
                : "This phone couldn't check your chip's signature, so a self-signed certificate can't be made from this read.",
            ]
          : verdict.reread
            ? ['fail', "Part of the chip's data doesn't match its signature. This can happen when the read is interrupted: read the chip again."]
            : ['fail', "The chip's data doesn't match its signature."];
  // The reader's own reason, so a report can say what happened. Technical text about the chip's
  // signed data, nothing personal.
  const reason = 'reason' in verdict && verdict.reason !== '' ? `Reader: ${verdict.reason}` : undefined;
  return <StatusCard status={status} title="Chip signature" text={text} detail={reason} />;
}

/** The opt-in face check (dev and preview builds): an offer before Continue, or the result once run. */
function FaceCheckEntry({ result }: { result: FlowState['faceCheck'] }) {
  if (result === null) {
    return <Button label="Check it's you (optional)" variant="secondary" onPress={() => router.push('/flow/face-check')} />;
  }
  const o = FACE_OUTCOME[result.match];
  return (
    <>
      <StatusCard
        status={o.status}
        title={`Face check: ${o.title}`}
        text={`${o.text} Checked on this phone. Kept with your certificate.`}
        detail={`Score ${result.score.toFixed(2)}`}
      />
      <TextButton label="Check again" onPress={() => router.push('/flow/face-check')} />
    </>
  );
}
