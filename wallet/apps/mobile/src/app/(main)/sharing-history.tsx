import { useState, useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { Text, View } from 'react-native';
import { Body, Spinner } from '@/components/ui';
import { Group } from '@/components/Group';
import { ListChecks, PlayCircle, ShieldCheck } from '@/components/icons';
import { RecoveryPage } from '@/recovery/RecoveryUI';
import { history, labels } from '@/sharing/history';
import { waitForCards } from '@/identity/home';

export default function History() {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof history>>>();
  const [confirm, ask] = useState(false);
  const [error, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [busy, setBusy] = useState(false);
  useFocusEffect(useCallback(() => {
    let live = true;
    fail(false);
    void waitForCards(history()).then(records => { if (live) setRows(records); }, () => { if (live) fail(true); });
    return () => { live = false; ask(false); setRows(undefined); };
    // Refresh on an explicit retry as well as on focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]));
  if (confirm) return <RecoveryPage back={() => { if (!busy) ask(false); }} title="Clear this history?" body="This removes the list from this wallet. It can’t take back an answer you gave."
    primary={{ label: 'Clear history', busy, onPress: async () => {
      setBusy(true);
      try { setRows(await history('clear')); } catch { fail(true); }
      finally { setBusy(false); ask(false); }
    } }} secondary={{ label: 'Keep history', disabled: busy, onPress: () => ask(false) }} />;
  return <RecoveryPage title="Sharing history" body="Your last 20 decisions on this phone. Each new request needs your approval."
    info={{ title: 'What can others see?', body: 'Practice stays on this phone. In a live check, the other wallet can see a one-time result. It can keep that answer. No one has ongoing access.' }}
    secondary={error ? { label: 'Try again', onPress: () => retry(n => n + 1) } : rows?.length ? { label: 'Clear history', onPress: () => ask(true) } : undefined}>
    {error ? <Body tone="error">Couldn’t open or update history.</Body> : !rows ? <Spinner /> : !rows.length ? (
      <View className="items-center gap-2 rounded-3xl bg-card px-6 py-8">
        <View className="mb-2 size-12 items-center justify-center rounded-full bg-bolt/10">
          <ListChecks className="text-bolt" size={24} />
        </View>
        <Text className="text-center font-heading text-headline font-semibold text-foreground">No activity yet</Text>
        <Text className="text-center text-callout text-muted-foreground">Card checks and practice runs will appear here.</Text>
      </View>
    ) : (
      <Group inset={60}>
        {rows.map(({ at, decision, code }, i) => {
          const Icon = code ? ShieldCheck : PlayCircle;
          return (
            <View key={i} className="flex-row items-start gap-3 p-4">
              <View className="size-8 items-center justify-center rounded-full bg-bolt/10">
                <Icon size={18} className="text-bolt" />
              </View>
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-body font-medium text-foreground">{labels[decision]}</Text>
                <Text className="text-footnote text-muted-foreground">{code ? 'Request ' + code.toUpperCase() : 'Example Cinema'} · {new Date(at).toLocaleString()}</Text>
              </View>
            </View>
          );
        })}
      </Group>
    )}
  </RecoveryPage>;
}
