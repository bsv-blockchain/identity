import { router } from 'expo-router';
import { IdCard, KeyRound, ShieldAlert, Smartphone } from '@/components/icons';
import { Choice, RecoveryPage, Tip } from '@/recovery/RecoveryUI';
import { Group } from '@/components/Group';

export default function ReplacementHelp() {
  return (
    <RecoveryPage title="Replace missing credentials"
      body="A new passport check can help establish who you are. It can’t recreate your old wallet key or automatically move an account.">
      <Tip icon={Smartphone} title="Check for an existing copy"
        body="Look for your old phone or encrypted identity file first. If a request stopped, retry on the original phone. Keep the app installed." />
      <Tip icon={IdCard} title="Ask each issuer"
        body="Contact the issuer through its official channel. Ask whether the previous credential is still active, whether it should be suspended and how to verify again. If you have an open request, ask them to check it first." />
      <Tip icon={KeyRound} title="Reconnect one service at a time"
        body="Ask each service how it handles lost access. Follow its verification steps and test your new sign-in. Some accounts may be lost permanently. Never send your recovery words or identity file to support." />
      <Group>
        <Choice icon={ShieldAlert} title="Someone may have my words" detail="Protect accounts and track responses" onPress={() => router.push('/(onboarding)/exposed')} />
        <Choice icon={Smartphone} title="My phone was stolen" onPress={() => router.push('/(onboarding)/stolen')} />
      </Group>
    </RecoveryPage>
  );
}
