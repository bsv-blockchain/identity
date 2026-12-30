import { router } from 'expo-router';
import { Group } from '@/components/Group';
import { InfoButton } from '@/components/InfoButton';
import { IdCard, ShieldAlert, Smartphone } from '@/components/icons';
import { Illustration } from '@/components/welcome/slides';
import { EmergencyAction } from '@/recovery/EmergencyAction';
import { RecoveryPage } from '@/recovery/RecoveryUI';

export default function Stolen() {
  return (
    <RecoveryPage guide art={<Illustration scene="lost" compact />}
      title="Lock your lost phone"
      body="Use Apple’s Find My or Google’s Find Hub on a safe device. Restoring Assert won’t lock the phone."
      secondary={{ label: 'Someone may have my 24 words', onPress: () => router.push('/(onboarding)/exposed') }}
      primary={{ label: 'Back to recovery', onPress: () => router.canGoBack() ? router.back() : router.replace('/(onboarding)/recover') }}
    >
      <Group inset={46}>
        <InfoButton rowIcon={Smartphone} title="Block your SIM"
          body="Call your phone company. Ask them to block the SIM or eSIM in the missing phone so nobody can use it to receive your sign-in codes." />
        <InfoButton rowIcon={ShieldAlert} title="Sign out the lost phone"
          body="Think of apps and websites you were signed in to on the lost phone, including email. On a device you trust, open each one’s security settings and sign out the lost phone. If you can’t, contact support." />
        <InfoButton rowIcon={IdCard} title="Pause or replace your cards"
          body="Contact each group that gave you an ID card. Use their official website or phone number. Ask them to pause the old card and tell you how to get a new one." />
      </Group>
      <EmergencyAction />
    </RecoveryPage>
  );
}
