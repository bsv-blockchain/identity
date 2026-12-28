import { router } from 'expo-router';
import { KeyRound, IdCard, Smartphone, ShieldAlert } from '@/components/icons';
import { RecoveryPage, Tip } from '@/recovery/RecoveryUI';

export default function Exposed() {
  return (
    <RecoveryPage title="Someone may have my words"
      body="Act now from a trusted device. Anyone with your words can use your key. Changing your PIN or restoring the same words won’t stop them."
      primary={{ label: 'Back to recovery', onPress: () => router.dismissTo('/(onboarding)/recover') }}>
      <Tip icon={ShieldAlert} title="Protect your accounts"
        body="Use official support channels. Ask each connected service to block the old key and end other sessions. Never share your words, even with support." />
      <Tip icon={IdCard} title="Contact each issuer"
        body="Report possible misuse. Ask about suspension, revocation and replacement. Confirm which credentials are still active." />
      <Tip icon={KeyRound} title="Prepare a separate wallet"
        body="Create a new wallet on a trusted second phone. Save and check its new words. Ask each service how to reconnect. Keep your old records until you know what you still need." />
      <Tip icon={Smartphone} title="Check what changed"
        body="Assert can’t revoke a copied key or sign you out elsewhere. Follow up with each service to confirm access was removed." />
    </RecoveryPage>
  );
}
