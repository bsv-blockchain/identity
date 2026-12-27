import { router } from 'expo-router';
import { CheckCheck, KeyRound, Smartphone } from '@/components/icons';
import { RecoveryPage, Tip } from '@/recovery/RecoveryUI';

export default function OldPhone() {
  return (
    <RecoveryPage
      title="From your old phone"
      body="Use your 24 words to open the same wallet key here. Your certificates stay on the old phone."
      primary={{ label: 'Enter my 24 words', onPress: () => router.push('/(onboarding)/restore') }}
    >
      <Tip
        icon={Smartphone}
        title="Open Assert on your old phone"
        body="Go to Settings → Move to a new phone. Keep both phones with you."
      />
      <Tip
        icon={KeyRound}
        title="Write down your words in private"
        body="Enter them here in order. Never send them by message or take a screenshot."
      />
      <Tip
        icon={CheckCheck}
        title="Compare the identity keys"
        body="Check the key shown here against the old phone before you restore. Keep the old phone until you’ve checked your certificates and accounts."
      />
    </RecoveryPage>
  );
}
