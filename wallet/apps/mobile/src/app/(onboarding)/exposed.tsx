import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { KeyRound, IdCard, ShieldAlert } from '@/components/icons';
import { Body, Button, TextButton } from '@/components/ui';
import { RecoveryPage, Tip } from '@/recovery/RecoveryUI';

const tasks = ['Old key blocked by service', 'Other sessions ended', 'Issuer revoked old credential',
  'Replacement issued', 'New access tested'];
const steps = ['Unknown', 'I requested this', 'I checked this with them'];

function Notes({ number }: { number: number }) {
  const [status, setStatus] = useState(() => tasks.map(() => 0));
  return (
    <View className="gap-4 rounded-2xl bg-card p-4">
      <Text accessibilityRole="header" className="font-heading text-title text-foreground">Account {number}</Text>
      {tasks.map((task, index) => {
        const value = status[index] ?? 0;
        const next = (value + 1) % steps.length;
        return (
          <View key={task} className="gap-1">
            <Body>{task}</Body>
            <Text accessibilityLiveRegion="polite" className="text-footnote text-muted-foreground">{steps[value]}</Text>
            <Button variant="secondary" label={next === 0 ? 'Reset to unknown' : steps[next]!}
              onPress={() => setStatus(prev => prev.map((v, i) => i === index ? next : v))} />
          </View>
        );
      })}
    </View>
  );
}

export default function Exposed() {
  const [accounts, setAccounts] = useState(0);
  return (
    <RecoveryPage title="Someone may have my words"
      body="Anyone with your words can use your key. Changing your PIN or restoring the same words won’t stop them. Use a safe device. If someone monitors you, consider whether account alerts could put you at risk."
      primary={{ label: 'Back to recovery', onPress: () => router.dismissTo('/(onboarding)/recover') }}>
      <Tip icon={ShieldAlert} title="Protect your accounts"
        body="Use official support channels. Ask each service to block the old key and end other sessions. Check both outcomes separately. Never share your words, even with support." />
      <Tip icon={IdCard} title="Contact each issuer"
        body="Ask about suspension, revocation and replacement. Check whether services still accept the old credential, including offline. Assert can’t revoke self-signed certificates." />
      <Tip icon={KeyRound} title="Prepare a separate wallet"
        body="Create a new wallet on a trusted second phone. Save and check its new words. Reconnect each service and test the new access before removing old records." />
      <View className="gap-3">
        <Text accessibilityRole="header" className="font-heading text-title text-foreground">My follow-up notes</Text>
        <Body tone="muted">These are your own notes. Assert sends no requests and can’t verify anyone’s response. Notes disappear when you leave this page. Leave anything uncertain as unknown.</Body>
        {Array.from({ length: accounts }, (_, i) => <Notes key={i} number={i + 1} />)}
        <Button variant="secondary" label={accounts ? 'Add another account' : 'Track an account'} onPress={() => setAccounts(n => n + 1)} />
        {accounts > 0 && <TextButton label="Clear my notes" onPress={() => setAccounts(0)} />}
      </View>
    </RecoveryPage>
  );
}
