import type { InfoTopic } from '@/components/InfoButton';

export const backupInfo: InfoTopic = {
  title: 'What do I need to get back in?',
  body: 'Your 24 words bring back your wallet key. This is what lets you use your wallet on another phone. Assert can’t reset it.\n\nYour identity file holds your digital ID and certificates. You need the matching words to open it. Keep the two in separate safe places.',
};

export const fileInfo: InfoTopic = {
  title: 'What’s in an identity file?',
  body: 'It saves your digital ID records, passport certificates and a list of cards you removed.\n\nIt leaves out your wallet key, money, payment history, photos, face checks and sign-ins.\n\nA file can show who signed a certificate. Check with the issuer and each service to see if it still works.',
};

export const practiceInfo: InfoTopic = {
  title: 'How does practice work?',
  body: 'Write down a sample card number. Meet up to two people you trust, one at a time. Pick people you can reach even if you lose this phone.\n\nTry using your card with either person. Practice with each one every year and when you change phones. You can also try it alone.\n\nThis exercise can’t open your real wallet or make a backup.',
};
