/*
 * Copy for reading the chip: how to hold the phone, and what to do after each kind of failure.
 * After the UK Home Office's scan-chip pattern and the GOV.UK ID Check app (close the passport,
 * take off cases, keep still, show the tips again before a retry), with the reader's position
 * per platform: iPhones read from the top edge, most Android phones from the middle of the back.
 * Apple's guidance for NFC copy: say "hold near" and "read", not "tap"; NFC is only named on
 * Android, where it is the setting's own name.
 */

export type ReaderCode =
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
  | 'READ_FAILED';

export function holdTips(os: 'ios' | 'android' | string): string[] {
  return [
    'Close your passport and take your phone out of its case.',
    os === 'ios'
      ? 'Hold the top of your iPhone flat against the front cover, about halfway down.'
      : 'Lay the back of your phone flat on the front cover, its middle over the middle of the passport.',
    'Keep both still until reading finishes. It takes a few seconds.',
  ];
}

/** What to try next, by failure. `null` where the title says it all. */
export function failureHelp(code: ReaderCode, os: 'ios' | 'android' | string): string | null {
  switch (code) {
    case 'TAG_LOST':
      return 'Keep your phone flat on the cover and still until reading finishes.';
    case 'TIMEOUT':
      return os === 'ios'
        ? 'Move the top of your iPhone slowly over the cover until it finds the chip.'
        : 'Move your phone slowly over the cover until it finds the chip. On some phones the reader is nearer the top.';
    case 'INVALID_MRZ_KEY':
    case 'INVALID_BAC_KEY':
      return 'The chip opens with the details from your photo page. Scan the page again, or check the details if you typed them.';
    case 'NFC_DISABLED':
      return 'Turn on NFC in your phone’s settings, then come back here.';
    case 'NFC_UNSUPPORTED':
      return 'Reading a passport chip needs a phone that can do it. Most recent phones can.';
    case 'PA_FAILED':
      return "The chip's data didn't pass the signature check on this phone.";
    case 'USER_CANCELED':
    case 'BUSY':
    case 'INVALID_CHALLENGE':
    case 'READ_FAILED':
      return null;
  }
}
