import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { CircleCheck, IdCard, LifeBuoy, ShieldQuestion, Smartphone, TriangleAlert } from '@/components/icons';
import { Body, Spinner, TextButton } from '@/components/ui';
import { Group } from '@/components/Group';
import { useBackupStatus } from '@/platform/backupGate';
import { didStoreForWallet } from '@/platform/didStore';
import { activeDidStorage, withWalletSession } from '@/platform/wallet';
import { collectRecords } from '@/recovery/identityRecords';
import { Choice, RecoveryPage, Tip } from '@/recovery/RecoveryUI';

async function readProgress() {
  return withWalletSession(async wallet => {
    try {
      const state = await (await didStoreForWallet(wallet)).load();
      const { records, localId, did } = await collectRecords(wallet, await activeDidStorage(), state);
      return { localId, networkId: !!did, count: records.certificates.length };
    } catch { return 'review' as const; }
  });
}

export default function RecoveryProgress() {
  const [status, setStatus] = useState<Awaited<ReturnType<typeof readProgress>> | 'locked'>();
  const backup = useBackupStatus();
  const [retry, setRetry] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    setStatus(undefined);
    readProgress().then(value => { if (active) setStatus(value); }, () => { if (active) setStatus('locked'); });
    return () => { active = false; };
    // Refresh on demand as well as when returning from another screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retry]));
  const checked = typeof status === 'object' ? status : undefined;
  const hasId = checked?.localId || checked?.networkId;
  return (
    <RecoveryPage title="Recovery progress"
      body="Here’s what Assert can check on this phone. Keep any working copy until you’ve confirmed access everywhere."
      primary={{ label: 'Go to Identity', onPress: () => { if (router.canDismiss()) router.dismissAll(); router.replace('/'); } }}>
      {!status ? <Spinner /> : <View className="gap-5 rounded-3xl bg-card p-5" accessibilityLiveRegion="polite">
        {status === 'locked' ? <Tip icon={TriangleAlert} title="Wallet check paused" body="Unlock your phone and try again. Keep the app installed." /> : <>
          <Tip icon={CircleCheck} title="Wallet key and storage opened"
            body={backup === 'quiz' ? 'You passed the backup quiz. Make sure your words are still available.'
              : backup === 'restored' ? 'Key restored. Check that you still have your written backup.' : 'Keep a copy of your recovery words away from this phone.'} />
          {status === 'review' ? <Tip icon={TriangleAlert} title="Identity records need a check"
            body="The records are incomplete or a request is still open. Keep both phones. Check the original request with your issuer before creating another ID." /> : <>
            <Tip icon={hasId ? CircleCheck : ShieldQuestion}
              title={checked?.networkId ? 'Digital ID records match' : checked?.localId ? 'Local ID matches' : 'No ID records found'}
              body={checked?.networkId ? 'The saved transactions match your key. Current network status is unchecked.'
                : checked?.localId ? 'Your self-signed card matches this key.' : 'If you had an ID, check your old phone or identity file first.'} />
            <Tip icon={checked?.count ? CircleCheck : ShieldQuestion}
              title={checked?.count ? checked.count + (checked.count === 1 ? ' readable certificate' : ' readable certificates') : 'No certificates found'}
              body={checked?.count ? 'Signatures checked. Confirm current acceptance with each issuer.' : 'Use your encrypted file or ask your issuer about replacement.'} />
          </>}
        </>}
        <Tip icon={ShieldQuestion} title="Service access unchecked" body="Sign in to each service separately. Private presentations require device authorization and current proofs. Restoring a key alone cannot enable them." />
      </View>}
      {status && <TextButton label="Check again" onPress={() => setRetry(n => n + 1)} />}
      <Group title="Next steps">
        {status === 'locked' ? <Choice icon={LifeBuoy} title="Unlock help" onPress={() => router.push('/(onboarding)/unlock-help')} /> : <>
          <Choice icon={IdCard} title="Encrypted identity file" detail="Save, check or restore records" onPress={() => router.push('/identity-file')} />
          <Choice icon={Smartphone} title="Move to a new phone" onPress={() => router.push('/move-wallet')} />
        </>}
        <Choice icon={LifeBuoy} title="I need a replacement" detail="Check with my issuer and services" onPress={() => router.push('/(onboarding)/replacement-help')} />
      </Group>
      <Body tone="muted">Other copies of your key still work. If someone has your words, contact each service right away.</Body>
    </RecoveryPage>
  );
}
