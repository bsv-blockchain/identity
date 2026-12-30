import { router } from 'expo-router';
import { useState } from 'react';
import { Group } from '@/components/Group';
import { Sheet } from '@/components/Sheet';
import { Button, TextButton, Body } from '@/components/ui';
import { IdCard, ShieldAlert } from '@/components/icons';
import { Illustration } from '@/components/welcome/slides';
import { Choice, RecoveryPage } from '@/recovery/RecoveryUI';
import { walletPresent } from '@/platform/wallet';

export default function StartOver() {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);
  async function create() {
    setChecking(true);
    try {
      if (await walletPresent()) {
        setError(true);
        return;
      }
      setConfirm(false);
      router.replace('/(onboarding)/create-wallet');
    } catch {
      setError(true);
    } finally {
      setChecking(false);
    }
  }
  return (
    <RecoveryPage
      guide art={<Illustration scene="verified" compact />}
      title="Starting fresh"
      body="Only your 24 words or a working phone can bring back your wallet. A new wallet won’t turn off the old key."
      info={{ title: 'What should I save?', body: 'Keep any phone that still opens your wallet. Write your new words on paper and keep them away from your phone. In Settings, open Recovery to check all 24. Practice contacts can’t bring back either wallet.' }}
      primary={{ label: 'Start a new wallet', onPress: () => setConfirm(true) }}
      secondary={{ label: 'Try another way', onPress: () => router.back() }}
    >
      <Group>
        <Choice icon={IdCard} title="How to replace an ID" onPress={() => router.push('/(onboarding)/replacement-help')} />
        <Choice icon={ShieldAlert} title="My phone was stolen" onPress={() => router.push('/(onboarding)/stolen')} />
      </Group>
      <Sheet
        open={confirm}
        onClose={() => !checking && setConfirm(false)}
        title="Create a separate wallet?"
        body="Your old ID and cards won’t move to this wallet. If you used Assert to sign in to an app or website, you could lose access for good."
      >
        {error && (
          <Body tone="error">We can’t confirm this phone is empty. Check for an existing wallet before starting over.</Body>
        )}
        <Button size="lg" label="Create new wallet" busy={checking} onPress={() => void create()} />
        <TextButton tone="quiet" disabled={checking} label="Cancel" onPress={() => setConfirm(false)} />
      </Sheet>
    </RecoveryPage>
  );
}
