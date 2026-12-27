import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';
import { Group } from '@/components/Group';
import { HandHeart, KeyRound, LifeBuoy, ShieldAlert, Smartphone, UsersRound } from '@/components/icons';
import { Choice, RecoveryPage } from '@/recovery/RecoveryUI';
import { walletPresent } from '@/platform/wallet';

export default function Recover() {
  const [present, setPresent] = useState<boolean | undefined>();
  useFocusEffect(
    useCallback(() => {
      let live = true;
      walletPresent().then(
        (v) => {
          if (live) setPresent(v);
        },
        () => {
          if (live) setPresent(undefined);
        }
      );
      return () => {
        live = false;
      };
    }, [])
  );
  return (
    <RecoveryPage title="Get back into Assert" body="What do you still have?">
      <Group>
        <Choice
          icon={Smartphone}
          title="My old phone"
          detail="Find your words on your other phone."
          onPress={() => router.push('/(onboarding)/old-phone')}
        />
        <Choice
          icon={KeyRound}
          title="My 24 words"
          detail="Restore your wallet key on this phone."
          onPress={() => router.push('/(onboarding)/restore')}
        />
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
          There’s already a wallet here. You’ll be asked before replacing it.
        </Text>
      )}
      <Group>
        <Choice icon={ShieldAlert} title="My phone was stolen" onPress={() => router.push('/(onboarding)/stolen')} />
      </Group>
    </RecoveryPage>
  );
}
