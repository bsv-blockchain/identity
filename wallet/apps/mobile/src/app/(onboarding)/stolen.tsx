import { router } from 'expo-router';
import { KeyRound, ShieldAlert, Smartphone, IdCard } from '@/components/icons';
import { RecoveryPage, Tip } from '@/recovery/RecoveryUI';

export default function Stolen() {
  return (
    <RecoveryPage
      title="Protect your identity"
      body="Restoring your key here won’t lock the missing phone. Assert can’t disable it remotely."
      secondary={{ label: 'Someone may have my words', onPress: () => router.push('/(onboarding)/exposed') }}
      primary={{ label: 'Back to recovery', onPress: () => router.dismissTo('/(onboarding)/recover') }}
    >
      <Tip
        icon={Smartphone}
        title="Lock the missing phone"
        body="Use Apple’s Find My or Google’s Find Hub from a trusted device. Ask your carrier to suspend the SIM."
      />
      <Tip
        icon={IdCard}
        title="Report missing credentials"
        body="Contact each issuer through its official channels. Ask which certificates they can suspend or replace."
      />
      <Tip
        icon={ShieldAlert}
        title="Check your accounts"
        body="Review devices and sign out the missing phone with each service. Keep track of what’s still active."
      />
      <Tip
        icon={KeyRound}
        title="Could someone have your words?"
        body="Treat your key as exposed. Tell each service before using it again. A new copy of the same key won’t protect it."
      />
    </RecoveryPage>
  );
}
