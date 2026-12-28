import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';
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
    <RecoveryPage title="Get back into Assert" body="What do you still have?">
      <Group>
        <Choice
          icon={Smartphone}
          title="My old phone"
          detail="Move your key and saved identity records."
          onPress={() => router.push('/(onboarding)/old-phone')}
        />
        <Choice
          icon={KeyRound}
          title="My 24 words"
          detail="Restore your wallet key on this phone."
          onPress={() => router.push('/(onboarding)/restore')}
        />
        <Choice icon={IdCard} title="My identity file and 24 words" detail="Check the file before restoring your key" onPress={() => router.push('/(onboarding)/restore-file')} />
        <Choice icon={LifeBuoy} title="I can’t unlock my wallet" onPress={() => router.push('/(onboarding)/unlock-help')} />
        {failed && <Choice icon={ShieldAlert} title="Retry wallet check" detail="We couldn’t verify this phone. Keep Assert installed." onPress={() => setAttempt(n => n + 1)} />}
        {present === false && (
          <Choice
            icon={LifeBuoy}
            title="I’ve lost everything"
            detail="See what you can recover and start fresh."
            onPress={() => router.push('/(onboarding)/start-over')}
          />
        )}
      </Group>
      <Group title="Practice with sample data" footer="Recovery contacts can’t restore a real wallet yet.">
        <Choice icon={UsersRound} title="Try recovery contacts" onPress={() => router.push('/(onboarding)/contacts')} />
        <Choice
          icon={HandHeart}
          title="Help someone"
          onPress={() => router.push({ pathname: '/(onboarding)/contacts', params: { mode: 'help' } })}
        />
      </Group>
      {present === true && (
        <Text className="text-footnote text-muted-foreground">
          There’s already a wallet here. You can check your words without changing it.
        </Text>
      )}
      <Group>
        <Choice icon={KeyRound} title="Someone may have my words" onPress={() => router.push('/(onboarding)/exposed')} />
        <Choice icon={ShieldAlert} title="My phone was stolen" onPress={() => router.push('/(onboarding)/stolen')} />
      </Group>
    </RecoveryPage>
  );
}
