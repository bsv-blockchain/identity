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
import { aaChallenge, certifierClaims, readerErrorMessage, type ReaderRetry } from 'identity-core';
import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { Button, Card, Label, Screen, TextButton, Title } from '@/components/ui';
import { FACE_OUTCOME, documentCells, type CheckStatus } from '@/certificate/detail';
import { StatusCard } from '@/components/StatusCard';
import { FlowSteps } from '@/components/flow/FlowSteps';
import { HoldPhoneArt } from '@/components/flow/HoldPhoneArt';
import { OnboardingStep } from '@/components/OnboardingStep';
import { failureHelp, holdTips, type ReaderCode } from '@/flow/chipHelp';
import { haptic } from '@/platform/haptics';
import { DocumentGrid } from '@/components/DocumentGrid';
import { Portrait } from '@/components/home/IdentityCard';
import { Section } from '@/components/Section';
import { IdCard } from '@/components/icons';
import { aaBindingNow } from '@/flow/aaBinding';
import { chipVerdict, type ChipVerdict } from '@/flow/chipVerdict';
import { exitFlow } from '@/flow/exitFlow';
import { masterListPath } from '@/flow/masterList';
import { setFlow, useFlowStore, type FlowState } from '@/flow/useFlowStore';
import { PHOTO_NOTE, PHOTO_QUESTION, cardFromFields } from '@/identity/card';
import { loadPhotoChoice, savePhotoChoice, type PhotoChoice } from '@/identity/photoChoice';
import { faceCheckEnabled } from '@/config';
import { certifierLabel } from '@/issuer/certifierChoice';
import type { IssuerMode } from '@/issuer/mode';
import { loadCertifier } from '@/platform/certifierStore';
import { currentIssuer } from '@/platform/issuerStore';
import { readerToCore } from '@/platform/readerErrorCode.check';
import { loadWallet } from '@/platform/wallet';

/** What Continue does with the read. `host` names the certifier set in Settings. */
function disclosure(issuer: IssuerMode, host: string | null): string {
  return issuer === 'certifier'
    ? `Continue sends your name, date of birth, nationality, document expiry and the chip's signed data to the certifier at ${host ?? 'the address set in Settings'}.`
    : 'Continue signs a certificate with these details on this phone. Nothing is sent to a verification service; the certificate is stored encrypted in your wallet.';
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
  const [host, setHost] = useState<string | null>(null);
  // Whether to read the photo for the card (asked once; undefined while loading, null if not asked yet).
  const [photo, setPhoto] = useState<PhotoChoice | null | undefined>(undefined);
  // Android: whether NFC is on (iOS has no switch), and whether the chip has been found during a read.
  const [nfc, setNfc] = useState<'on' | 'off' | 'unsupported' | 'unknown'>('unknown');
  const [found, setFound] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    // No NFC at all (some phones, emulators) is not the same as NFC switched off.
    isNfcSupported()
      .then((ok) => (ok ? isNfcEnabled().then((on) => setNfc(on ? 'on' : 'off')) : setNfc('unsupported')))
      .catch(() => undefined);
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
    loadCertifier().then((c) => setHost(c === null ? null : certifierLabel(c)));
  }, []);

  if (bacKey === null) return <Redirect href="/flow/scan" />;

  async function start() {
    if (bacKey === null) return;
    setReading(true);
    setFound(false);
    setError(null);
    try {
      const path = await masterListPath();
      // The chip signs a challenge made from this wallet's key (kept as evidence with the
      // certificate); without the key it signs a random one.
      const aaBinding = await aaBindingNow(async () => (await (await loadWallet()).wallet.getPublicKey({ identityKey: true })).publicKey, new Date());
      const result = await readPassport({
        bacKey,
        // The photo is read only if the holder chose to keep it on their card.
        includeImages: photo === 'keep',
        ...(path !== undefined ? { masterListPath: path } : {}),
        ...(aaBinding !== null ? { activeAuthChallenge: aaChallenge(aaBinding) } : {}),
      });
      void haptic.success();
      setFlow({ read: result, sponsored: null, aaBinding });
    } catch (e) {
      const err = readerError(e);
      // Cancelling is not a failure: back to the start, without an error.
      if (err.code === 'USER_CANCELED') return;
      void haptic.error();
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
      <Screen>
        <FlowSteps current={2} />
        <Title>Passport read</Title>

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

        <Section icon={IdCard} title="Document">
          <DocumentGrid cells={documentCells(claims)} />
          <Text className="px-1 text-caption text-muted-foreground">
            As stored on your passport&apos;s chip. Long names can be shortened there, as on the photo page&apos;s code lines.
          </Text>
        </Section>

        {verdict.canContinue && !(verdict.kind === 'not-checked' && issuer === 'self') ? (
          issuer !== null && (
            <>
              <Card>
                <Label>When you continue</Label>
                <Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">{disclosure(issuer, host)}</Text>
                {read.originalFacePhoto !== undefined && <Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">{PHOTO_NOTE}</Text>}
              </Card>
              {faceCheckEnabled() && read.originalFacePhoto !== undefined && <FaceCheckEntry result={faceCheck} />}
              <Button label="Continue" onPress={() => router.push(issuer === 'certifier' ? '/flow/verifying' : '/flow/self-signed')} />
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

  return (
    <OnboardingStep
      icon={IdCard}
      progress={<FlowSteps current={1} />}
      back={false}
      title={reading ? (found ? 'Reading the chip' : 'Hold your phone to the passport') : error !== null ? error.title : "Read your passport's chip"}
      body={
        reading
          ? found
            ? 'Keep still. This takes a few seconds.'
            : os === 'ios'
              ? 'Hold the top of your iPhone against the front cover.'
              : 'Lay the back of your phone on the front cover.'
          : (help ?? 'The chip holds the details from your photo page, signed by the country that issued your passport.')
      }
      primary={
        photo == null || noNfc
          ? undefined
          : nfcOff && os === 'android'
            ? { label: 'Turn on NFC', onPress: () => void openNfcSettings() }
            : error === null || error.retry === 'chip'
              ? { label: reading ? 'Reading…' : error === null ? 'Start reading' : 'Try again', onPress: () => void start(), disabled: reading }
              : error.retry === 'scan'
                ? { label: 'Scan your document again', onPress: () => router.replace('/flow/scan') }
                : undefined
      }
      secondary={{ label: 'Cancel', onPress: () => (reading ? stopReading() : exitFlow()) }}
    >
      <HoldPhoneArt reading={reading} />
      {/* Before the first read, and again after a failure: what to do, before trying again. */}
      {!reading && (
        <Card>
          <Label>How to hold it</Label>
          {holdTips(os).map((t, i) => (
            <View key={t} className="flex-row items-start gap-3">
              <View className="size-6 items-center justify-center rounded-full bg-secondary">
                <Text className="text-caption font-semibold text-foreground">{i + 1}</Text>
              </View>
              <Text textBreakStrategy="balanced" className="min-w-0 flex-1 text-body text-foreground">{t}</Text>
            </View>
          ))}
        </Card>
      )}
      {noNfc && error === null && (
        <StatusCard status="fail" title="This phone can't read passport chips" text={failureHelp('NFC_UNSUPPORTED', os) ?? ''} />
      )}
      {!noNfc && nfcOff && os === 'android' && error === null && (
        <StatusCard status="warning" title="NFC is off" text="Your phone reads the chip with NFC. Turn it on in Settings, then come back here." />
      )}
      {photo === null && (
        <Card>
          <Label>Your passport photo</Label>
          <Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">{PHOTO_QUESTION}</Text>
          <Button label="Keep my photo on this phone" onPress={() => void savePhotoChoice('keep').then(() => setPhoto('keep'))} />
          <Button label="Don't read my photo" variant="secondary" onPress={() => void savePhotoChoice('skip').then(() => setPhoto('skip'))} />
        </Card>
      )}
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
