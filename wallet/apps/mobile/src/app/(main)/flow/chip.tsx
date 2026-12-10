import { NfcPassportReaderErrorCode, readPassport } from 'expo-nfc-passport-reader';
import { Redirect, router } from 'expo-router';
import { certifierClaims, readerErrorMessage, type ReaderRetry } from 'identity-core';
import { useEffect, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { Body, Button, Screen, TextButton, Title } from '@/components/ui';
import { country } from '@/certificate/country';
import { documentCells, type CheckStatus } from '@/certificate/detail';
import { StatusGlyph } from '@/components/CheckRow';
import { DocumentGrid } from '@/components/DocumentGrid';
import { IdCard } from '@/components/icons';
import { chipVerdict, type ChipVerdict } from '@/flow/chipVerdict';
import { exitFlow } from '@/flow/exitFlow';
import { masterListPath } from '@/flow/masterList';
import { setFlow, useFlowStore } from '@/flow/useFlowStore';
import { PHOTO_NOTE, formatDocDate } from '@/identity/card';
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
  const { bacKey, read } = useFlowStore();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<{ title: string; retry: ReaderRetry } | null>(null);
  // Settings > Testing decides who issues the certificate; read once when the screen opens.
  const [issuer, setIssuer] = useState<IssuerMode | null>(null);
  const [host, setHost] = useState<string | null>(null);

  useEffect(() => {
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
        includeImages: true,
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
    const name = [claims.givenNames, claims.surname].filter(Boolean).join(' ');
    const expiry = formatDocDate(claims.documentExpiry);
    const place = claims.issuingState ? `${country(claims.issuingState).name} passport` : 'Passport';
    return (
      <Screen>
        <Title>Passport read</Title>

        {/* who, after the prototype's assertion-result.tsx header */}
        <View className="flex-row items-start gap-4 rounded-2xl border border-border bg-card p-4">
          <View className="min-w-0 flex-1">
            <Text className="font-heading text-[22px] font-semibold uppercase leading-tight text-foreground">{name || 'Passport holder'}</Text>
            <Text className="mt-1 text-[13px] text-muted-foreground">
              {expiry === null ? place : `${place}, good until ${expiry}`}
            </Text>
          </View>
          {read.originalFacePhoto !== undefined ? (
            <Image
              source={{ uri: `data:image/jpeg;base64,${read.originalFacePhoto}` }}
              className="aspect-[3/4] w-24 rounded-xl border border-border"
              resizeMode="cover"
              accessibilityLabel="Passport portrait"
            />
          ) : (
            <View className="aspect-[3/4] w-24 items-center justify-center rounded-xl bg-secondary">
              <Text className="font-heading text-2xl font-semibold text-muted-foreground">{initials(claims.givenNames, claims.surname)}</Text>
            </View>
          )}
        </View>

        <VerdictCard verdict={verdict} issuer={issuer} />

        <View className="gap-2">
          <View className="flex-row items-center gap-2">
            <IdCard className="text-muted-foreground" size={16} />
            <Text className="font-heading text-lg font-semibold text-foreground">Document</Text>
          </View>
          <DocumentGrid cells={documentCells(claims)} />
        </View>

        {verdict.canContinue ? (
          issuer !== null && (
            <>
              <View className="gap-2 rounded-2xl border border-border bg-card p-4">
                <Text className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">When you continue</Text>
                <Text className="text-[13px] leading-relaxed text-muted-foreground">{disclosure(issuer, host)}</Text>
                {read.originalFacePhoto !== undefined && <Text className="text-[13px] leading-relaxed text-muted-foreground">{PHOTO_NOTE}</Text>}
              </View>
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
      <Body>Close your passport and hold the top of your phone flat against the front cover. Keep it still until reading finishes.</Body>
      {error !== null && <Body tone="error">{error.title}</Body>}
      {error === null || error.retry === 'chip' ? (
        <Button label={reading ? 'Reading…' : error === null ? 'Start reading' : 'Try again'} onPress={start} disabled={reading} />
      ) : error.retry === 'scan' ? (
        <Button label="Scan the photo page again" onPress={() => router.replace('/flow/scan')} />
      ) : null}
      <TextButton label="Cancel" onPress={exitFlow} disabled={reading} />
    </Screen>
  );
}

function initials(given: string, surname: string): string {
  return [given, surname].map((p) => p.trim()[0] ?? '').join('') || '?';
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
        : ['fail', "The chip's data doesn't match its signature."];
  const tint = status === 'pass' ? 'bg-positive/15' : status === 'fail' ? 'bg-destructive/15' : 'bg-secondary';
  return (
    <View className="flex-row items-start gap-3 rounded-2xl border border-border bg-card p-4">
      <View className={`size-9 items-center justify-center rounded-full ${tint}`}>
        <StatusGlyph status={status} size={16} />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-[15px] font-medium text-foreground">Chip signature</Text>
        <Text className={`text-[13px] leading-relaxed ${status === 'fail' ? 'text-destructive' : 'text-muted-foreground'}`}>{text}</Text>
      </View>
    </View>
  );
}
