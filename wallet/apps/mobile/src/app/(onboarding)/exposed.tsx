import { EmergencyAction } from '@/recovery/EmergencyAction';
import { Illustration } from '@/components/welcome/slides';
import { Group } from '@/components/Group';
import { InfoButton } from '@/components/InfoButton';
import { Sheet } from '@/components/Sheet';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { CircleCheck, KeyRound, IdCard, ShieldAlert, ShieldQuestion, Timer, PenLine, LifeBuoy } from '@/components/icons';
import { Button, TextButton } from '@/components/ui';
import { RecoveryPage } from '@/recovery/RecoveryUI';

const tasks = ['Service blocked my old key', 'Other devices signed out', 'Issuer cancelled my old certificate',
  'I got a replacement', 'I tested my new sign-in'];
const steps = ['Unknown', 'I asked', 'I confirmed it'] as const;
const signInSteps = ['Unknown', 'Testing', 'I signed in'] as const;
const icons = [ShieldQuestion, Timer, CircleCheck] as const;

function Notes({ number, status, change }: { number: number; status: number[]; change: (index: number, value: number) => void }) {
  return (
    <View className="gap-1 rounded-2xl bg-card p-4">
      <Text accessibilityRole="header" className="font-heading text-title text-foreground">Account {number}</Text>
      {tasks.map((task, index) => {
        const value = status[index] ?? 0;
        const labels = index === tasks.length - 1 ? signInSteps : steps;
        const next = (value + 1) % labels.length;
        const Icon = icons[value] ?? ShieldQuestion;
        return (
          <Pressable key={task} accessibilityRole="button"
            accessibilityLabel={task + '. ' + labels[value]}
            accessibilityHint={'Change note to ' + labels[next]}
            className="min-h-[52px] flex-row items-center gap-3 rounded-xl px-1 py-2 active:bg-secondary"
            onPress={() => change(index, next)}>
            <Icon size={20} className={value === 2 ? 'text-positive' : 'text-muted-foreground'} />
            <View className="flex-1 gap-1">
              <Text className="text-callout font-semibold text-foreground">{task}</Text>
              <Text accessibilityLiveRegion="polite" className="text-footnote text-bolt">{labels[value]}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function Exposed() {
  const [notes, showNotes] = useState(false);
  const [accounts, setAccounts] = useState<number[][]>([]);
  const [step, go] = useState(0);
  const pages = ['Protect your accounts', 'Pause your cards', 'Start with a new key'];
  const back = () => { if (step) go(step - 1); else if (router.canGoBack()) router.back(); else router.replace('/(onboarding)/recover'); };
  return (
    <RecoveryPage guide key={step} back={back} title={pages[step]!}
      headerEnd={
        <Pressable accessibilityRole="button" accessibilityLabel="Keep track of my calls" accessibilityState={{ expanded: notes }}
          onPress={() => showNotes(true)} className="min-h-[44px] flex-row items-center gap-2 rounded-full px-3 active:bg-secondary">
          <PenLine size={17} className="text-bolt" />
          <Text className="text-callout font-semibold text-bolt">Call notes</Text>
        </Pressable>
      }
      art={<View className="items-center gap-4">
        <Illustration scene={step === 2 ? 'key' : step === 1 ? 'cards' : 'lost'} compact />
        <Text className="text-footnote font-semibold text-bolt">Step {step + 1} of 3</Text>
      </View>}
      body={step === 0 ? 'Your 24 words still work. Before you sign in, ask each service to block the old key and sign out other devices.'
        : step === 1 ? 'Ask each card issuer to pause or cancel your old card and help you get a new one.'
          : 'Create a separate wallet on a phone you trust. Save and check the new words. Don’t reuse the old ones.'}
      primary={{ label: step === 2 ? 'Back to recovery' : 'Next · ' + pages[step + 1], onPress: () => {
        if (step < 2) go(step + 1);
        else if (router.canGoBack()) router.back();
        else router.replace('/(onboarding)/recover');
      } }}>
      {step === 0 && <>
        <Text textBreakStrategy="balanced" className="text-center text-callout font-medium text-foreground">
          Use a safe device. Alerts could put you at risk if someone monitors your accounts.
        </Text>
        <Group inset={46}>
          <InfoButton rowIcon={LifeBuoy} title="What can I say?"
            body="“Someone may have my wallet key. Please block that key, sign out other devices and tell me how to get back into my account safely.” Ask them to confirm both changes." />
          <InfoButton rowIcon={ShieldAlert} title="Will a new PIN help?"
            body="Anyone with the words can use your wallet. A new PIN protects only this phone. Restoring your wallet or deleting the app won’t stop them either. Never share your words, even with support." />
        </Group>
      </>}
      {step === 1 && <>
        <Group inset={46}>
          <InfoButton rowIcon={IdCard} title="How do I pause a card?"
            body="In Recovery, open My cards and accounts. Tap a card, then Check card status. If you can’t pause it there, contact the group that gave you the card through their official website." />
          <InfoButton rowIcon={ShieldAlert} title="Will all copies stop working?"
            body="Some places accept cards offline. Ask each service what they check. Assert can’t cancel a card you signed yourself." />
        </Group>
        <EmergencyAction />
      </>}
      {step === 2 && <>
        <Group inset={46}>
          <InfoButton rowIcon={KeyRound} title="How do I switch accounts?"
            body="Ask each service to link your account to the new wallet. Keep your old records until you’ve tested every new sign-in. A new wallet can’t turn off your old key." />
        </Group>
        <EmergencyAction fresh />
      </>}
      <Sheet open={notes} onClose={() => showNotes(false)} title="Call notes"
        body="Tap a row to update it. Your notes stay private and disappear when you leave the guide.">
        {accounts.map((status, i) => <Notes key={i} number={i + 1} status={status}
          change={(task, value) => setAccounts(list => list.map((row, j) => i === j
            ? row.map((v, t) => t === task ? value : v) : row))} />)}
        <Button variant="secondary" label={accounts.length ? 'Add another account' : 'Track an account'} onPress={() => setAccounts(rows => [...rows, tasks.map(() => 0)])} />
        {accounts.length > 0 && <TextButton label="Clear my notes" onPress={() => setAccounts([])} />}
        <Button size="lg" label="Done" onPress={() => showNotes(false)} />
      </Sheet>
    </RecoveryPage>
  );
}
