import type { InfoTopic } from '../InfoButton';

export type SlideKey = 'intro' | 'read' | 'check' | 'verified';

// The short version stays on screen. Privacy, storage and recovery details
// are available at the reader's pace, including with reduced motion enabled.
export const SLIDES: readonly { key: SlideKey; title: string; body: string; info: InfoTopic }[] = [
  {
    key: 'intro',
    title: 'Your digital ID',
    body: 'Use your passport to create a digital ID you can keep on your phone.',
    info: {
      title: 'What do I need?',
      body: 'You can explore Assert now. To get a passport certificate, you’ll need a passport with a chip and a phone that can read it.\n\nBefore you scan, write down your 24 recovery words and keep them somewhere safe, away from your phone.',
    },
  },
  {
    key: 'read',
    title: 'Scan your passport',
    body: 'Scan the photo page, then hold your phone against the passport to read its chip.',
    info: {
      title: 'What does the chip do?',
      body: 'It stores a digital copy of your passport details. Your phone reads them for you, so you don’t have to type them in.\n\nThe country that issued your passport added a digital signature. It helps show whether anyone changed those details.',
    },
  },
  {
    key: 'check',
    title: 'Who signs your card?',
    body: 'Sign it yourself on this phone. If enabled, a verification service checks your passport details and signs it.',
    info: {
      title: 'Who sees my details?',
      body: 'When you sign your own card, your details stay on your phone.\n\nIf you use a service, it receives your passport details to check the chip’s signature and issue a certificate. It keeps your ID and certificate numbers. Your digital ID number becomes part of a permanent public record.\n\nThis checks the chip data. It doesn’t compare your face, test whether the chip was copied or check the printed page for fakes.',
    },
  },
  {
    key: 'verified',
    title: 'Keep your ID safe',
    body: 'Save your 24 words and your identity file in separate safe places. You’ll need both on a new phone.',
    info: {
      title: 'How do I back up my wallet?',
      body: 'Assert makes your wallet key on this phone. Your 24 words bring back the key. Anyone who has them can use it. Never share them.\n\nSave an identity file separately for your ID and certificates. Find both in Settings → Recovery.',
    },
  },
];
