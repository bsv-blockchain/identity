import { NfcPassportReaderErrorCode, readPassport } from 'expo-nfc-passport-reader';
import { Redirect, router } from 'expo-router';
import { readerErrorMessage, type ReaderRetry } from 'identity-core';
import { useEffect, useState } from 'react';
import { Image } from 'react-native';
import { Body, Button, Screen, TextButton, Title } from '@/components/ui';
import { chipVerdict } from '@/flow/chipVerdict';
import { exitFlow } from '@/flow/exitFlow';
import { masterListPath } from '@/flow/masterList';
import { setFlow, useFlowStore } from '@/flow/useFlowStore';
import { PHOTO_NOTE } from '@/identity/card';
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
    return (
      <Screen>
        <Title>Passport read</Title>
        {read.originalFacePhoto !== undefined && (
          <Image
            source={{ uri: `data:image/jpeg;base64,${read.originalFacePhoto}` }}
            className="h-40 w-[120px] self-center rounded-lg"
            accessibilityLabel="Passport portrait"
          />
        )}
        <Body>
          {read.firstName} {read.lastName}
        </Body>
        {verdict.kind === 'issuer-confirmed' && (
          <Body tone="success">This phone confirmed the country that issued your passport.</Body>
        )}
        {verdict.kind === 'issuer-unknown' && (
          <Body tone="muted">
            {issuer === 'certifier'
              ? "This phone couldn't establish who issued your passport. The verification service will check it next."
              : "This phone couldn't establish who issued your passport. A self-signed certificate records only what was read."}
          </Body>
        )}
        {verdict.kind === 'signature-mismatch' && <Body tone="error">The chip&apos;s data doesn&apos;t match its signature.</Body>}
        {verdict.canContinue ? (
          issuer !== null && (
            <>
              <Body tone="muted">{disclosure(issuer, host)}</Body>
              {read.originalFacePhoto !== undefined && <Body tone="muted">{PHOTO_NOTE}</Body>}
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
