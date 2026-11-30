// Compile-time only: identity-core's ReaderErrorCode must equal the reader's
// NfcPassportReaderErrorCode values. A code added or removed on either side
// fails `pnpm typecheck` here.
import type { NfcPassportReaderErrorCode } from 'expo-nfc-passport-reader';
import type { ReaderErrorCode } from 'identity-core';

type ReaderCodes = `${NfcPassportReaderErrorCode}`;

export const readerToCore = (c: ReaderCodes): ReaderErrorCode => c;
export const coreToReader = (c: ReaderErrorCode): ReaderCodes => c;
