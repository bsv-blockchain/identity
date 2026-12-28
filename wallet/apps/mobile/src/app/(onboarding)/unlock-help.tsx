import { router } from 'expo-router';
import { KeyRound, LifeBuoy, Smartphone } from '@/components/icons';
import { RecoveryPage, Tip } from '@/recovery/RecoveryUI';

export default function UnlockHelp() {
  return (
    <RecoveryPage title="Can’t unlock your wallet?"
      body="Keep Assert installed. Erasing this phone or removing its screen lock could destroy your only working key."
      primary={{ label: 'I have my 24 words', onPress: () => router.push('/(onboarding)/restore') }}
      secondary={{ label: 'Other recovery options', onPress: () => router.dismissTo('/(onboarding)/recover') }}>
      <Tip icon={Smartphone} title="Wait and try again"
        body="If the check is locked, wait for the phone’s timer. Use your device passcode if offered. Some older Android phones require a fingerprint." />
      <Tip icon={KeyRound} title="Forgot the device code?"
        body="Assert can’t reset it. Check your device maker’s official support before any reset. Look for another phone that still opens your wallet." />
      <Tip icon={LifeBuoy} title="Keep a working copy"
        body="Use your words on a trusted second phone if possible. Without a working wallet or your words, Assert and practice contacts can’t recover your key." />
    </RecoveryPage>
  );
}
