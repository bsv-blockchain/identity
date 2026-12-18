/**
 * Mirrors expo-nfc-passport-reader's `NfcPassportReaderErrorCode` values.
 * identity-core cannot import the Expo module; apps/mobile holds a type-level
 * check that the two stay identical.
 */
export type ReaderErrorCode =
  | 'INVALID_BAC_KEY'
  | 'INVALID_MRZ_KEY'
  | 'TAG_LOST'
  | 'TIMEOUT'
  | 'USER_CANCELED'
  | 'NFC_DISABLED'
  | 'NFC_UNSUPPORTED'
  | 'BUSY'
  | 'INVALID_CHALLENGE'
  | 'PA_FAILED'
  | 'READ_FAILED'

/** `chip`: hold the passport to the phone again. `scan`: rescan the photo page. `none`: no retry helps. */
export type ReaderRetry = 'chip' | 'scan' | 'none'

export function readerErrorMessage(code: ReaderErrorCode): { title: string; retry: ReaderRetry } {
  switch (code) {
    case 'INVALID_BAC_KEY':
      return { title: "We couldn't read the details on your photo page", retry: 'scan' }
    case 'INVALID_MRZ_KEY':
      return { title: "Your passport didn't accept the scanned details", retry: 'scan' }
    case 'TAG_LOST':
      return { title: 'The passport moved away from the phone', retry: 'chip' }
    case 'TIMEOUT':
      return { title: "We didn't find your passport in time", retry: 'chip' }
    case 'USER_CANCELED':
      return { title: 'Reading was cancelled', retry: 'chip' }
    case 'NFC_DISABLED':
      return { title: 'Passport reading is turned off in Settings', retry: 'none' }
    case 'NFC_UNSUPPORTED':
      return { title: "This phone can't read passports", retry: 'none' }
    case 'BUSY':
      return { title: 'A reading is already in progress', retry: 'chip' }
    // The chip's challenge was malformed before any reading began. A new
    // challenge comes with the next attempt.
    case 'INVALID_CHALLENGE':
      return { title: "We couldn't start reading your passport", retry: 'chip' }
    case 'PA_FAILED':
      return { title: "We couldn't confirm this passport is genuine", retry: 'none' }
    case 'READ_FAILED':
      return { title: 'Something went wrong reading your passport', retry: 'chip' }
    default: {
      const unreachable: never = code
      throw new Error(`unknown reader error code: ${String(unreachable)}`)
    }
  }
}
