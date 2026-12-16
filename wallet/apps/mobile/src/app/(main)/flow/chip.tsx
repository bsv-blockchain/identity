import { NfcPassportReaderErrorCode, readPassport } from 'expo-nfc-passport-reader';
import { Redirect, router } from 'expo-router';
import { certifierClaims, readerErrorMessage, type ReaderRetry } from 'identity-core';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Label, Screen, TextButton, Title } from '@/components/ui';
import { FACE_OUTCOME, documentCells, type CheckStatus } from '@/certificate/detail';
import { StatusCard } from '@/components/StatusCard';
import { Steps } from '@/components/Steps';
import { DocumentGrid } from '@/components/DocumentGrid';
import { Portrait } from '@/components/home/IdentityCard';
import { Section } from '@/components/Section';
import { IdCard } from '@/components/icons';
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

/** What Continue does with the read. `host` names the certifier set in Settings. */
function disclosure(issuer: IssuerMode, host: string | null): string {
  return issuer === 'certifier'
    ? `Continue sends your name, date of birth, nationality, document expiry and the chip's signed data to the certifier at ${host ?? 'the address set in Settings'}.`
    : 'Continue signs a certificate with these details on this phone. Nothing is sent to a verification service; the certificate is stored encrypted in your wallet.';
}

const CODES = new Set<string>(Object.values(NfcPassportReaderErrorCode));

function readerError(e: unknown): { title: string; retry: ReaderRetry } {
  const code = (e as { code?: unknown } | null)?.code;
  return readerErrorMessage(typeof code === 'string' && CODES.has(code) ? readerToCore(code as NfcPassportReaderErrorCode) : 'READ_FAILED');
}

export default function Chip() {
  const { bacKey, read, faceCheck } = useFlowStore();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<{ title: string; retry: ReaderRetry } | null>(null);
  // Settings > Testing decides who issues the certificate; read once when the screen opens.
  const [issuer, setIssuer] = useState<IssuerMode | null>(null);
  const [host, setHost] = useState<string | null>(null);
  // Whether to read the photo for the card (asked once; undefined while loading, null if not asked yet).
  const [photo, setPhoto] = useState<PhotoChoice | null | undefined>(undefined);

  useEffect(() => {
    loadPhotoChoice().then(setPhoto, () => setPhoto(null));
    currentIssuer().then(setIssuer, () => setIssuer('self'));
    loadCertifier().then((c) => setHost(c === null ? null : certifierLabel(c)));
  }, []);

  if (bacKey === null) return <Redirect href="/flow/scan" />;

  async function start() {
    if (bacKey === null) return;
    setReading(true);
    setError(null);
    try {
      const path = await masterListPath();
      const result = await readPassport({
        bacKey,
        // The photo is read only if the holder chose to keep it on their card.
        includeImages: photo === 'keep',
        ...(path !== undefined ? { masterListPath: path } : {}),
      });
      setFlow({ read: result, sponsored: null });
    } catch (e) {
      setError(readerError(e));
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
        <Title>Passport read</Title>

        {/* who, after the prototype's assertion-result.tsx header */}
        <Card row>
          <View className="min-w-0 flex-1">
            <Text className="font-heading text-[22px] font-semibold uppercase leading-tight text-foreground">{card.name}</Text>
            <Text className="mt-1 text-[13px] text-muted-foreground">
              {card.goodUntil === null ? card.document : `${card.document}, good until ${card.goodUntil}`}
            </Text>
          </View>
          {read.originalFacePhoto !== undefined ? (
            <Portrait photo={read.originalFacePhoto} className="aspect-[3/4] w-24 rounded-xl border border-border" />
          ) : (
            <View className="aspect-[3/4] w-24 items-center justify-center rounded-xl bg-secondary">
              <Text className="font-heading text-2xl font-semibold text-muted-foreground">{card.initials}</Text>
            </View>
          )}
        </Card>

        <VerdictCard verdict={verdict} issuer={issuer} />

        <Section icon={IdCard} title="Document">
          <DocumentGrid cells={documentCells(claims)} />
        </Section>

        {verdict.canContinue && !(verdict.kind === 'not-checked' && issuer === 'self') ? (
          issuer !== null && (
            <>
              <Card>
                <Label>When you continue</Label>
                <Text className="text-[13px] leading-relaxed text-muted-foreground">{disclosure(issuer, host)}</Text>
                {read.originalFacePhoto !== undefined && <Text className="text-[13px] leading-relaxed text-muted-foreground">{PHOTO_NOTE}</Text>}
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

  return (
    <Screen>
      <Title>Read the chip</Title>
      <Steps
        title="How to read it"
        steps={['Close your passport.', 'Hold the top of your phone flat against the front cover.', 'Keep it still until reading finishes.']}
      />
      {photo === null && (
        <Card>
          <Label>Your passport photo</Label>
          <Text className="text-[13px] leading-relaxed text-muted-foreground">{PHOTO_QUESTION}</Text>
          <Button label="Keep my photo on this phone" onPress={() => void savePhotoChoice('keep').then(() => setPhoto('keep'))} />
          <Button label="Don't read my photo" variant="secondary" onPress={() => void savePhotoChoice('skip').then(() => setPhoto('skip'))} />
        </Card>
      )}
      {reading && <StatusCard status="working" title="Reading the chip" text="Keep your phone still against the cover." />}
      {error !== null && <StatusCard status="fail" title="The chip wasn't read" text={error.title} />}
      {photo == null ? null : error === null || error.retry === 'chip' ? (
        <Button label={reading ? 'Reading…' : error === null ? 'Start reading' : 'Try again'} onPress={start} disabled={reading} />
      ) : error.retry === 'scan' ? (
        <Button label="Scan your document again" onPress={() => router.replace('/flow/scan')} />
      ) : null}
      <TextButton label="Cancel" onPress={exitFlow} disabled={reading} />
    </Screen>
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
      <StatusCard status={o.status} title={`Face check: ${o.title}`} text={`${o.text} Score ${result.score.toFixed(2)}, checked on this phone. Kept with your certificate.`} />
      <TextButton label="Check again" onPress={() => router.push('/flow/face-check')} />
    </>
  );
}
