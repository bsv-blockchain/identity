import { pilotEnabled } from '@/config';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { backupInfo } from '@/recovery/topics';
import { Group } from '@/components/Group';
import { IdCard, HandHeart, KeyRound, LifeBuoy, ShieldAlert, Smartphone, UsersRound } from '@/components/icons';
import { Choice, RecoveryPage } from '@/recovery/RecoveryUI';
import { walletPresent } from '@/platform/wallet';

export default function Recover() {
  const [present, setPresent] = useState<boolean | undefined>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      setFailed(false);
      setPresent(undefined);
      walletPresent().then(
        (v) => {
          if (live) setPresent(v);
        },
        () => {
          if (live) setFailed(true);
        }
      );
      return () => {
        live = false;
      };
      // Retry should re-run inspection while this screen is still focused.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [attempt])
  );
  return (
    <RecoveryPage title="Get back into Assert" info={backupInfo}
      body={present ? 'There’s a wallet here. You can check your words without changing it.' : 'What do you still have?'}>
      <Group title="Urgent help">
        <Choice icon={KeyRound} title="Someone may have my words" onPress={() => router.push('/(onboarding)/exposed')} />
        <Choice icon={ShieldAlert} title="My phone was lost or stolen" onPress={() => router.push('/(onboarding)/stolen')} />
      </Group>
      <Group title="Open my wallet">
        <Choice
          icon={Smartphone}
          title="My old phone"
          onPress={() => router.push('/(onboarding)/old-phone')}
        />
        <Choice
          icon={KeyRound}
          title="My 24 words"
          onPress={() => router.push('/(onboarding)/restore')}
        />
        <Choice icon={IdCard} title="My identity file and 24 words" onPress={() => router.push('/(onboarding)/restore-file')} />
        <Choice icon={LifeBuoy} title="I can’t unlock my wallet" onPress={() => router.push('/(onboarding)/unlock-help')} />
        {failed && <Choice icon={ShieldAlert} title="Retry wallet check" detail="We couldn’t verify this phone. Keep Assert installed." onPress={() => setAttempt(n => n + 1)} />}
        {present === false && (
          <Choice
            icon={LifeBuoy}
            title="I’ve lost everything"
            onPress={() => router.push('/(onboarding)/start-over')}
          />
        )}
      </Group>
      {pilotEnabled() && <Group>
        <Choice icon={UsersRound} title="Test wallet recovery" detail="Pilot · Test wallets only" onPress={() => router.push('/(onboarding)/assisted-pilot')} />
      </Group>}
      <Group title="Practice only" footer="Practice contacts can’t open your wallet.">
        <Choice icon={UsersRound} title="Try recovery contacts" onPress={() => router.push('/(onboarding)/contacts')} />
        <Choice
          icon={HandHeart}
          title="Help someone"
          onPress={() => router.push({ pathname: '/(onboarding)/contacts', params: { mode: 'help' } })}
        />
      </Group>
    </RecoveryPage>
  );
}
