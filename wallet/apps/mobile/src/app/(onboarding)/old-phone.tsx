import { router } from 'expo-router';
import { CheckCheck, KeyRound, Smartphone } from '@/components/icons';
import { RecoveryPage, Tip } from '@/recovery/RecoveryUI';

export default function OldPhone() {
  return (
    <RecoveryPage
      title="From your old phone"
      body="Save an encrypted identity file from the old phone first. With your 24 words you can restore its ID records and certificates here."
      primary={{ label: 'Choose identity file', onPress: () => router.push('/(onboarding)/restore-file') }}
      secondary={{ label: 'Use only my 24 words', onPress: () => router.push('/(onboarding)/restore') }}
    >
      <Tip
        icon={Smartphone}
        title="Open Assert on your old phone"
        body="Go to Settings → Recovery → Move to a new phone. Save the file where you can reach it from this phone."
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
