import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { Check, IdCard, KeyRound, LifeBuoy, Trash2 } from '@/components/icons';
import { Sheet } from '@/components/Sheet';
import { Button, TextButton } from '@/components/ui';
import { unlockMessage } from '@/onboarding/restore';
import { useBackupStatus } from '@/platform/backupGate';
import { getState, PILOT_HELPER, TRIAL_HELPER } from '@/platform/secureStore';
import { deleteWalletFromDevice, deletionPending } from '@/platform/wallet';
import { DELETE_COPY } from './content';
import { deletionPlan, type DeleteStep } from './deletion';

export function DeleteWalletSheet({ onClose }: { onClose: () => void }) {
  const backup = useBackupStatus();
  const [helper, setHelper] = useState<boolean | null>(null);
  const [step, setStep] = useState<DeleteStep>('prepare');
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const deleting = useRef(false);
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 350 || fontScale > 1.2;
  const preparing = step === 'prepare';
  const incomplete = step === 'incomplete';
  const plan = deletionPlan(step, backup, acknowledged);

  useEffect(() => {
    let live = true;
    void Promise.all([
      getState(TRIAL_HELPER).then(Boolean, () => true),
      getState(PILOT_HELPER).then(Boolean, () => true),
      deletionPending().catch(() => false),
    ]).then(([trial, pilot, pending]) => {
      if (!live) return;
      setHelper(trial || pilot);
      if (pending) setStep('incomplete');
    });
    return () => { live = false; };
  }, []);

  function close() {
    if (!deleting.current) onClose();
  }

  async function remove() {
    if (!plan.canDelete || deleting.current) return;
    deleting.current = true;
    setBusy(true);
    setError(null);
    try {
      // A retry must never start a fresh deletion after the pending operation clears.
      if (incomplete && !await deletionPending()) {
        onClose();
        return;
      }
      await deleteWalletFromDevice();
      onClose();
      router.replace('/(onboarding)/welcome');
    } catch (e) {
      if (incomplete) setError('We couldn’t finish deleting. Keep Assert installed and try again.');
      else if (await deletionPending().catch(() => true)) setStep('incomplete');
      else setError(unlockMessage(e));
    } finally {
      deleting.current = false;
      setBusy(false);
    }
  }

  return (
    <Sheet open centered onClose={close}
      icon={preparing ? (
        <View className="size-14 items-center justify-center rounded-full bg-bolt/10">
          <LifeBuoy size={28} className="text-bolt" strokeWidth={1.8} />
        </View>
      ) : (
        <View className="size-14 items-center justify-center rounded-full bg-destructive/10">
          <Trash2 size={26} className="text-destructive" strokeWidth={1.8} />
        </View>
      )}
      title={preparing ? 'Before you delete' : incomplete ? 'Deletion paused' : DELETE_COPY.title}
      body={preparing ? plan.message : incomplete
        ? 'Some wallet data may still be on this phone. Keep Assert installed and try again to finish deleting it.'
        : DELETE_COPY.body}
    >
      <View className="gap-5">
        {preparing && backup !== null && helper !== null && (
          <View className={stacked ? 'gap-3' : 'flex-row gap-3'}>
            <BackupCard icon={KeyRound} title={plan.words.label} detail="To open your wallet" stacked={stacked}
              onPress={() => { close(); router.push(plan.words.route); }} />
            <BackupCard icon={IdCard} title="Save ID file" detail="To restore your cards" stacked={stacked}
              onPress={() => { close(); router.push('/identity-file'); }} />
          </View>
        )}
        {helper && !incomplete && (
          <Text textBreakStrategy="balanced" className="text-center text-callout text-destructive">
            This phone will stop helping others recover their wallets. Tell anyone you help first.
          </Text>
        )}
        {plan.showRisk && (
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: acknowledged, disabled: busy }}
            disabled={busy} onPress={() => setAcknowledged(value => !value)}
            className="min-h-14 flex-row items-center justify-center gap-3 rounded-2xl bg-card px-4 py-3 active:opacity-70">
            <View className={`size-6 items-center justify-center rounded-lg border-2 ${acknowledged ? 'border-bolt bg-bolt' : 'border-muted-foreground'}`}>
              {acknowledged && <Check size={16} className="text-white" strokeWidth={3} />}
            </View>
            <Text textBreakStrategy="balanced" className="flex-1 text-center text-callout font-medium text-foreground">
              I understand I could lose access for good without my 24 words.
            </Text>
            <View className="size-6" />
          </Pressable>
        )}
        {error && <Text accessibilityRole="alert" className="text-center text-callout text-destructive">{error}</Text>}
        {preparing ? (
          <View className="gap-3">
            <Button size="lg" label="Review deletion" disabled={backup === null || helper === null} onPress={() => setStep('review')} />
            <TextButton tone="quiet" label={DELETE_COPY.keep} onPress={close} />
          </View>
        ) : (
          <View className="gap-3">
            {/* Keep the destructive action away from the previous Review button. */}
            <Button size="lg" variant="secondary" disabled={busy} label={incomplete ? 'Close' : DELETE_COPY.keep} onPress={close} />
            <Button size="lg" variant="destructive" label={incomplete ? 'Finish deleting' : DELETE_COPY.confirm}
              disabled={!plan.canDelete} busy={busy} onPress={remove} />
          </View>
        )}
      </View>
    </Sheet>
  );
}

function BackupCard({ icon: Icon, title, detail, stacked, onPress }: {
  icon: typeof IdCard; title: string; detail: string; stacked: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      className={`${stacked ? '' : 'min-w-0 flex-1'} items-center justify-center gap-1 rounded-3xl bg-card px-2 py-4 active:opacity-70`}>
      <Icon className="mb-1 text-bolt" size={24} strokeWidth={1.8} />
      <Text className="text-center text-callout font-semibold text-bolt">{title}</Text>
      <Text textBreakStrategy="balanced" className="text-center text-footnote text-muted-foreground">{detail}</Text>
    </Pressable>
  );
}
