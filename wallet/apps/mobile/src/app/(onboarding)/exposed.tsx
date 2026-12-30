import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Group } from '@/components/Group';
import { InfoButton } from '@/components/InfoButton';
import { Sheet } from '@/components/Sheet';
import { Illustration } from '@/components/welcome/slides';
import { CircleCheck, KeyRound, IdCard, ShieldAlert, ShieldQuestion, Timer, ListChecks, LifeBuoy } from '@/components/icons';
import { Button, TextButton } from '@/components/ui';
import { signInHelp } from '@/i18n';
import { EmergencyAction } from '@/recovery/EmergencyAction';
import { RecoveryPage } from '@/recovery/RecoveryUI';

const requested = ['Not started', 'I asked', 'Confirmed'] as const;
const checklists = {
  signIns: {
    label: 'App or website',
    add: 'Track another app or website',
    tasks: [
      { title: 'Block my old wallet key', states: requested },
      { title: 'Sign out other devices', states: requested },
      { title: 'Try my new sign-in', states: ['Not started', 'Testing', 'I signed in'] },
    ],
  },
  cards: {
    label: 'ID card',
    add: 'Track another card',
    tasks: [
      { title: 'Pause or cancel my old card', states: requested },
      { title: 'Get a replacement card', states: ['Not started', 'I asked', 'Received'] },
    ],
  },
} as const;
type Kind = keyof typeof checklists;
const icons = [ShieldQuestion, Timer, CircleCheck] as const;
const newChecklist = (kind: Kind) => checklists[kind].tasks.map(() => 0);

function Checklist({ kind, rows, update }: { kind: Kind; rows: number[][]; update: (rows: number[][]) => void }) {
  const { label, tasks, add } = checklists[kind];
  return (
    <View className="gap-2">
      {rows.map((row, i) => {
        const name = label + ' ' + (i + 1);
        return (
          <View key={i} className="gap-1 rounded-2xl bg-card p-4">
            <View className="flex-row flex-wrap items-center justify-between gap-2">
              <Text accessibilityRole="header" className="font-heading text-headline text-foreground">{name}</Text>
              <Text className="text-footnote font-medium text-muted-foreground">{row.filter(v => v === 2).length} of {tasks.length} done</Text>
            </View>
            {tasks.map(({ title, states }, j) => {
              const value = row[j] ?? 0;
              const next = (value + 1) % states.length;
              const Icon = icons[value] ?? ShieldQuestion;
              return (
                <Pressable key={title} accessibilityRole="button"
                  accessibilityLabel={name + '. ' + title + '. ' + states[value]}
                  accessibilityHint={'Change checklist status to ' + states[next]}
                  className="min-h-[52px] flex-row items-center gap-3 rounded-xl px-1 py-2 active:bg-secondary"
                  onPress={() => update(rows.map((item, k) => k === i ? item.map((v, t) => t === j ? next : v) : item))}>
                  <Icon size={20} className={value === 2 ? 'text-positive' : 'text-muted-foreground'} />
                  <View className="flex-1 gap-1">
                    <Text className="text-callout font-semibold text-foreground">{title}</Text>
                    <Text accessibilityLiveRegion="polite" className="text-footnote text-bolt">{states[value]}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        );
      })}
      <Button variant="secondary" label={add} onPress={() => update([...rows, newChecklist(kind)])} />
    </View>
  );
}

const pages = {
  signIns: {
    title: 'Protect your sign-ins',
    body: 'Before you sign in again, ask each app or website to block your old wallet key and sign out other devices.',
    art: 'lost',
  },
  cards: {
    title: 'Pause your cards',
    body: 'If you have ID cards in Assert, ask each issuer to pause or cancel the old card and help you get a new one.',
    art: 'cards',
  },
  key: {
    title: 'Start with a new key',
    body: 'Create a separate wallet on a phone you trust. Save and check the new words. Your old words still work, so don’t reuse them.',
    art: 'key',
  },
} as const;

export default function Exposed() {
  const [tracking, showTracker] = useState(false);
  const [signIns, setSignIns] = useState(() => [newChecklist('signIns')]);
  const [cards, setCards] = useState(() => [newChecklist('cards')]);
  const [usedElsewhere, choose] = useState<boolean>();
  const [step, go] = useState(0);
  const leave = () => router.canGoBack() ? router.back() : router.replace('/(onboarding)/recover');

  if (usedElsewhere === undefined) return (
    <RecoveryPage guide key="question" back={leave} art={<Illustration scene="key" compact />}
      title="Have you used Assert elsewhere?"
      body="Anyone with your 24 words can open your wallet. Think of apps or websites where you used Assert to sign in or prove who you are."
      primary={{ label: 'Yes, or I’m not sure', onPress: () => choose(true) }}
      secondary={{ label: 'I haven’t used Assert elsewhere', onPress: () => choose(false) }}>
      <Group inset={46}>
        <InfoButton rowIcon={LifeBuoy} {...signInHelp} />
        <InfoButton rowIcon={ShieldAlert} title="Will a new PIN help?"
          body="A new PIN protects only this phone. Anyone with your words can still open your wallet on another phone. Restoring your wallet or deleting the app won’t stop them. Never share your words, even with support." />
      </Group>
    </RecoveryPage>
  );

  const path = usedElsewhere ? ['signIns', 'cards', 'key'] as const : ['cards', 'key'] as const;
  const current = path[step]!;
  const page = pages[current];
  const next = path[step + 1];
  const showSignIns = usedElsewhere && current !== 'cards';
  const showCards = current !== 'signIns';
  const changed = (rows: number[][]) => rows.length > 1 || rows[0]?.some(Boolean);
  return (
    <RecoveryPage guide key={current} back={() => step === 0 ? choose(undefined) : go(step - 1)} title={page.title}
      headerEnd={
        <Pressable accessibilityRole="button" accessibilityHint="Open the optional security checklist" accessibilityState={{ expanded: tracking }}
          onPress={() => showTracker(true)} className="min-h-[44px] shrink flex-row items-center gap-2 rounded-full px-3 active:bg-secondary">
          <ListChecks size={19} className="text-bolt" />
          <Text className="shrink text-callout font-semibold text-bolt">Track my progress</Text>
        </Pressable>
      }
      art={<View className="items-center gap-4">
        <Illustration scene={page.art} compact />
        <Text className="text-footnote font-semibold text-bolt">Step {step + 1} of {path.length}</Text>
      </View>}
      body={page.body}
      primary={next ? { label: 'Next · ' + pages[next].title, onPress: () => go(step + 1) }
        : { label: 'Back to recovery', onPress: leave }}>
      {current === 'signIns' && <>
        <Text textBreakStrategy="balanced" className="text-center text-callout font-medium text-foreground">
          Use a safe device. If someone monitors your sign-ins, alerts could put you at risk.
        </Text>
        <Group inset={46}>
          <InfoButton rowIcon={LifeBuoy} title="Sample message for support"
            body={'Use the official app or website to contact support.\n\n“Someone may have my recovery words. Please block my old wallet key and sign out all other devices. Can you confirm both steps and tell me how to sign back in safely?”\n\nNever share your 24 words, even with support.'} />
          <InfoButton rowIcon={ShieldQuestion} {...signInHelp} />
        </Group>
      </>}
      {current === 'cards' && <>
        <Group inset={46}>
          <InfoButton rowIcon={IdCard} title="How do I pause a card?"
            body="In Recovery, open More recovery options, then My ID cards. Choose a card and tap Check card status. If you can’t pause it there, contact the issuer through its official website." />
          <InfoButton rowIcon={ShieldAlert} title="Will all copies stop working?"
            body="Some places accept cards offline. Ask each service what they check. Assert can’t cancel a card you signed yourself." />
        </Group>
        <EmergencyAction />
      </>}
      {current === 'key' && <>
        {usedElsewhere && <Group inset={46}>
          <InfoButton rowIcon={KeyRound} title="How do I sign in again?"
            body="Ask each app or website how to switch to your new wallet. Keep your old records until you’ve tested every new sign-in." />
        </Group>}
        <EmergencyAction fresh />
      </>}
      <Sheet open={tracking} onClose={() => showTracker(false)} title="Security checklist"
        body="Tap a step to update its status. This optional checklist won’t contact anyone or make changes for you.">
        <View className="gap-4">
          <Text className="text-callout text-muted-foreground">Your progress stays on this phone and clears when you leave the guide.</Text>
          {showSignIns && <Checklist kind="signIns" rows={signIns} update={setSignIns} />}
          {showCards && <Checklist kind="cards" rows={cards} update={setCards} />}
          <Button size="lg" label="Back to guide" onPress={() => showTracker(false)} />
          {((showSignIns && changed(signIns)) || (showCards && changed(cards))) &&
            <TextButton tone="quiet" label="Reset this checklist" onPress={() => {
              if (showSignIns) setSignIns([newChecklist('signIns')]);
              if (showCards) setCards([newChecklist('cards')]);
            }} />}
        </View>
      </Sheet>
    </RecoveryPage>
  );
}
