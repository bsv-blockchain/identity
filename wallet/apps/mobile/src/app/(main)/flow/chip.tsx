import { NfcPassportReaderErrorCode, readPassport } from 'expo-nfc-passport-reader';
import { Redirect, router } from 'expo-router';
import { readerErrorMessage, type ReaderRetry } from 'identity-core';
import { useState } from 'react';
import { Image } from 'react-native';
import { Body, Button, Screen, TextButton, Title, useTheme } from '@/components/ui';
import { exitFlow } from '@/flow/exitFlow';
import { masterListPath } from '@/flow/masterList';
import { setFlow, useFlowStore } from '@/flow/useFlowStore';
import { readerToCore } from '@/platform/readerErrorCode.check';

const CODES = new Set<string>(Object.values(NfcPassportReaderErrorCode));

function readerError(e: unknown): { title: string; retry: ReaderRetry } {
  const code = (e as { code?: unknown } | null)?.code;
  return readerErrorMessage(typeof code === 'string' && CODES.has(code) ? readerToCore(code as NfcPassportReaderErrorCode) : 'READ_FAILED');
}

export default function Chip() {
  const t = useTheme();
  const { bacKey, read } = useFlowStore();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<{ title: string; retry: ReaderRetry } | null>(null);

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
    return (
      <Screen>
        <Title>Passport read</Title>
        {read.originalFacePhoto !== undefined && (
          <Image
            source={{ uri: `data:image/jpeg;base64,${read.originalFacePhoto}` }}
            style={{ width: 120, height: 160, borderRadius: 8, alignSelf: 'center' }}
            accessibilityLabel="Passport portrait"
          />
        )}
        <Body>
          {read.firstName} {read.lastName}
        </Body>
        {read.verification.passportCorrectlySigned ? (
          <Body color={t.success}>This phone confirmed the country that issued your passport.</Body>
        ) : (
          <Body color={t.onSurfaceMuted}>
            This phone couldn&apos;t establish who issued your passport. The verification service will check it next.
          </Body>
        )}
        <Button label="Continue" onPress={() => router.push('/flow/verifying')} />
        <TextButton label="Cancel" onPress={exitFlow} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>Read the chip</Title>
      <Body>Close your passport and hold the top of your phone flat against the front cover. Keep it still until reading finishes.</Body>
      {error !== null && <Body color={t.error}>{error.title}</Body>}
      {error === null || error.retry === 'chip' ? (
        <Button label={reading ? 'Reading…' : error === null ? 'Start reading' : 'Try again'} onPress={start} disabled={reading} />
      ) : error.retry === 'scan' ? (
        <Button label="Scan the photo page again" onPress={() => router.replace('/flow/scan')} />
      ) : null}
      <TextButton label="Cancel" onPress={exitFlow} disabled={reading} />
    </Screen>
  );
}
