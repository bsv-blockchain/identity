import type { ReactNode } from 'react';
import { View } from 'react-native';
import { exitFlow } from '@/flow/exitFlow';
import type { IdentityCardData } from '@/identity/card';
import { IdentityCard } from '../home/IdentityCard';
import { BadgeCheck } from '../icons';
import { OnboardingStep } from '../OnboardingStep';
import { Page } from '../Page';
import { Details } from '../Section';
import { Body, Button, Title } from '../ui';
import { Illustration } from '../welcome/slides';

export function CertificateResult({ card, photo, children }: {
  card: IdentityCardData;
  photo: string | null;
  children: ReactNode;
}) {
  return (
    <Page className="gap-3 px-5 pb-5" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: 20, paddingVertical: 24 }}
      footer={<Button size="lg" label="Done" onPress={exitFlow} />}>
      <View className="gap-2">
        <Title>Saved to your wallet</Title>
        <Body tone="muted">{card.selfSigned
          ? 'You signed this card on your phone. No outside service checked it.'
          : 'The issuer checked the signature on your passport chip before issuing this card.'}</Body>
      </View>
      <IdentityCard card={card} photo={photo} />
      <Details icon={BadgeCheck} title="Certificate details">{children}</Details>
      <Body tone="muted">Open this card in Identity to see the checks. Sharing isn’t available yet.</Body>
    </Page>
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
