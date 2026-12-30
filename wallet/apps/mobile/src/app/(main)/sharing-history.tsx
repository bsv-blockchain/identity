import { useState, useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { View } from 'react-native';
import { Body, Spinner } from '@/components/ui';
import { Details } from '@/components/Section';
import { ShieldCheck } from '@/components/icons';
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
  if (confirm) return <RecoveryPage title="Clear this history?" body="This removes the list from this wallet. It can’t take back an answer you gave."
    primary={{ label: 'Clear history', busy, onPress: async () => {
      setBusy(true);
      try { setRows(await history('clear')); } catch { fail(true); }
      finally { setBusy(false); ask(false); }
    } }} secondary={{ label: 'Keep history', disabled: busy, onPress: () => ask(false) }} />;
  return <RecoveryPage title="Sharing history" body="The last 20 decisions saved on this phone. No one has ongoing access."
    secondary={error ? { label: 'Try again', onPress: () => retry(n => n + 1) } : rows?.length ? { label: 'Clear history', onPress: () => ask(true) } : undefined}>
    <Details icon={ShieldCheck} title="What can others see?">
      <Body>Practice stays on this phone. In a live check, the other wallet can see a one-time result. It can keep that answer. Each new check needs your approval.</Body>
    </Details>
    {error ? <Body tone="error">Couldn’t open or update history.</Body> : !rows ? <Spinner /> : !rows.length ? <Body>No decisions saved here yet.</Body> :
      rows.map(({ at, decision, code }, i) => <View key={i} className="gap-1 rounded-3xl bg-card p-4">
        <Body>{labels[decision]}</Body>
        <Body tone="muted">{new Date(at).toLocaleString()}{code ? ' · ' + code.toUpperCase() : ' · Example Cinema'}</Body>
      </View>)}
  </RecoveryPage>;
}
