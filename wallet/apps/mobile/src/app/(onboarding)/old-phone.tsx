import { router } from 'expo-router';
import { Group } from '@/components/Group';
import { InfoButton } from '@/components/InfoButton';
import { CheckCheck, KeyRound, Smartphone } from '@/components/icons';
import { RecoveryArt } from '@/recovery/RecoveryArt';
import { RecoveryPage } from '@/recovery/RecoveryUI';

export default function OldPhone() {
  return (
    <RecoveryPage guide
      title="Use your old phone"
      art={<RecoveryArt scene="phones" />}
      body="Keep your old phone until your ID and cards work here. If you used Assert to sign in anywhere, try those sign-ins too."
      primary={{ label: 'Choose identity file', onPress: () => router.push('/(onboarding)/restore-file') }}
      secondary={{ label: 'Use only my 24 words', onPress: () => router.push('/(onboarding)/restore') }}
    >
      <Group inset={46}>
        <InfoButton rowIcon={Smartphone} title="Save your identity file"
          body="On your old phone, open Assert. Go to Settings → Recovery → Move to a new phone. Save the file where you can open it here." />
        <InfoButton rowIcon={KeyRound} title="Find your 24 words"
          body="Your words bring back the wallet key. You also need the file for your ID and cards. Write the words down in private. Never send them or take a screenshot." />
        <InfoButton rowIcon={CheckCheck} title="Check both phones match"
          body="On the old phone, tap Show comparison code. Scan it with this phone, or compare every group of letters and numbers by hand. Stop if any group is different." />
      </Group>
    </RecoveryPage>
  );
}
