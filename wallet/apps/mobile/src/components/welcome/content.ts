/**
 * Copy for the first-run introduction, ported from the prototype's /welcome
 * (prototype/components/welcome) and rewritten to what 0.1 actually does.
 *
 * Every line names a mechanism the app really has. The prototype's lines about
 * nothing leaving the device, offline processing, a network never learning your
 * name, trusted-contact recovery, face matching and handles describe features
 * 0.1 does not have: the verification service does see the passport details.
 * See welcome.test.ts for the claims that must not come back.
 */

export type IconName = 'ShieldCheck' | 'Zap' | 'KeyRound' | 'Eye' | 'BadgeCheck' | 'LifeBuoy';

export type Benefit = { icon: IconName; title: string; body: string };

/** Two groups of three: what it does for you, then how your data and keys are handled. */
export const BENEFITS: readonly Benefit[] = [
  {
    icon: 'ShieldCheck',
    title: 'Checked, not just scanned',
    body: "Your passport's chip is signed by the country that issued it. That signature is what gets checked.",
  },
  {
    icon: 'Zap',
    title: 'No forms to fill in',
    body: 'Scan the photo page, hold your phone to the chip, and your details are read for you.',
  },
  {
    icon: 'BadgeCheck',
    title: 'A certificate you hold',
    body: 'Your passport certificate sits in your wallet, tied to a DID: a digital ID recorded on the BSV blockchain.',
  },
  {
    icon: 'KeyRound',
    title: 'Your keys, on this phone',
    body: 'Assert creates your wallet here. Its keys never leave this device.',
  },
  {
    icon: 'Eye',
    title: 'Clear about what is shared',
    body: 'A verification service checks your passport details to issue the certificate. It keeps only your DID and certificate number.',
  },
  {
    icon: 'LifeBuoy',
    title: 'Backed up by you',
    body: 'Before scanning your passport, write down your 24-word recovery phrase. Keep it safe and offline.',
  },
];

export const INTRO_TITLE = 'An identity you hold';

export type SlideKey = 'intro' | 'read' | 'check' | 'verified';

/** The opening slide carries its own heading and list; the other three have art above a title and body. */
export const SLIDES: readonly { key: SlideKey; title?: string; body?: string }[] = [
  { key: 'intro' },
  {
    key: 'read',
    title: 'Never type your details again',
    body: 'Scan the photo page to find the code lines, then hold your phone to the passport to read its chip.',
  },
  {
    key: 'check',
    title: 'Tampered data gets nowhere',
    body: 'The chip\'s data is checked against its digital signature, and the signature against the country that issued it. Your phone checks first, then the verification service checks again.',
  },
  {
    key: 'verified',
    title: 'Proved once, held by you',
    body: 'Your passport certificate and DID live in your wallet. Sharing them comes later.',
  },
];

/**
 * The checks cloud. `run: false` pills stay outlined with a dash, as the
 * prototype does for what a phone cannot do: 0.1 has no face match, no active
 * authentication and no printed-feature (UV/IR) checks.
 */
export const CHECKS: readonly { label: string; run: boolean }[] = [
  { label: 'Chip signature', run: true },
  { label: 'Data hashes', run: true },
  { label: 'Issuing country', run: true },
  { label: 'Details match', run: true },
  { label: 'Not expired', run: true },
  { label: 'DG1', run: true },
  { label: 'DG2', run: true },
  { label: 'EF.SOD', run: true },
  { label: 'Face match', run: false },
  { label: 'Active authentication', run: false },
  { label: 'Printed features', run: false },
];

/** The specimen page's fields, as chips beside the passport on the read slide. */
export const READ_CHIPS = ['XR1231883', 'Specimen', 'Vzorka', '11.11.1911', '18.09.2034'] as const;
