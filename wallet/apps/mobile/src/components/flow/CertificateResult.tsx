import type { ReactNode } from 'react';
import { exitFlow } from '@/flow/exitFlow';
import type { IdentityCardData } from '@/identity/card';
import { IdentityCard } from '../home/IdentityCard';
import { BadgeCheck } from '../icons';
import { OnboardingStep } from '../OnboardingStep';
import { Details } from '../Section';
import { Body, Button, Screen } from '../ui';
import { Illustration } from '../welcome/slides';

export function CertificateResult({ card, photo, children }: {
  card: IdentityCardData;
  photo: string | null;
  children: ReactNode;
}) {
  return (
    <Screen title="Saved to your wallet"
      body={card.selfSigned
        ? 'You signed this card on your phone. No outside service checked it.'
        : 'The issuer checked the signature on your passport chip before issuing this card.'}
      footer={<Button size="lg" label="Done" onPress={exitFlow} />}>
      <IdentityCard card={card} photo={photo} />
      <Details icon={BadgeCheck} title="Card details">{children}</Details>
      <Body tone="muted">Tap this card’s badge to see what was checked.</Body>
    </Screen>
  );
}

export function CertificateProgress({ local = false, error, retry }: {
  local?: boolean;
  error: string | null;
  retry: () => void;
}) {
  return (
    <OnboardingStep back={false} icon={BadgeCheck} art={<Illustration scene={error ? 'cards' : 'check'} compact />}
      title={error ? 'Certificate setup paused' : local ? 'Signing your card' : 'Requesting your card'}
      body={error ?? (local ? 'Your wallet is signing the certificate on this phone.' : 'Waiting for the verification service to issue your passport certificate.')}
      primary={error ? { label: local ? 'Try again' : 'Send details again', onPress: retry } : undefined}
      secondary={error || local ? { label: 'Cancel', onPress: exitFlow } : undefined}
    />
  );
}
