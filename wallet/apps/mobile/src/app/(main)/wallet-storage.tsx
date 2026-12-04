import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { Body, Button, Field, Screen, Segmented, Title } from '@/components/ui';
import { loadStorageChoice } from '@/platform/storageStore';
import { switchStorage } from '@/platform/wallet';
import { sameStorage, storageLabel, storageUrlProblem, type StorageChoice } from '@/storage/choice';

type Kind = StorageChoice['kind'];

/**
 * Settings > Testing > Wallet storage: keep the wallet's data on this phone (the default), or on
 * a storage server, such as one a developer runs locally. Saving reopens the wallet there after
 * the device check; nothing is saved if the server can't be reached.
 */
export default function WalletStorage() {
  const [current, setCurrent] = useState<StorageChoice | null>(null);
  const [kind, setKind] = useState<Kind>('local');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadStorageChoice().then((c) => {
      setCurrent(c);
      setKind(c.kind);
      setUrl(c.kind === 'remote' ? c.url : (process.env.EXPO_PUBLIC_WALLET_STORAGE_URL ?? ''));
    });
  }, []);

  const apply = async (next: StorageChoice) => {
    setBusy(true);
    setError(null);
    try {
      await switchStorage(next);
      router.back();
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      setError(next.kind === 'remote' ? `Couldn't open the wallet on ${storageLabel(next)}: ${why}` : why);
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (current === null) return;
    const address = url.trim();
    if (kind === 'remote') {
      const problem = storageUrlProblem(address);
      if (problem !== null) {
        setError(problem);
        return;
      }
    }
    const next: StorageChoice = kind === 'local' ? { kind: 'local' } : { kind: 'remote', url: address };
    if (sameStorage(next, current)) {
      router.back();
      return;
    }
    Alert.alert(
      'Move to other storage?',
      `Your wallet key stays on this phone. Certificates saved ${current.kind === 'local' ? 'on this phone' : `on ${storageLabel(current)}`} stay there and won't show until you switch back.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Switch', onPress: () => void apply(next) },
      ]
    );
  };

  return (
    <Screen back>
      <View className="gap-2">
        <Title>Wallet storage</Title>
        <Body tone="muted">
          Where your wallet keeps its certificates. Your key never leaves this phone either way. Self-signed certificates work on this phone; the certifier needs
          a storage server.
        </Body>
      </View>

      <Segmented
        options={[
          { value: 'local', label: 'On this phone' },
          { value: 'remote', label: 'Storage server' },
        ]}
        value={kind}
        onChange={(v) => {
          setKind(v);
          setError(null);
        }}
      />

      {kind === 'remote' && (
        <View className="gap-2">
          <Field
            label="Server address"
            value={url}
            onChangeText={(v) => {
              setUrl(v);
              setError(null);
            }}
            placeholder="https://storage.example.com"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            inputMode="url"
          />
          <Body tone="muted">
            A wallet-infra storage server on testnet. It must use https; plain http only works for localhost (on the Android emulator, run adb reverse tcp:8098
            tcp:8098 and use http://localhost:8098).
          </Body>
        </View>
      )}

      {error !== null && <Body tone="error">{error}</Body>}

      <Button label="Save" onPress={save} busy={busy} disabled={current === null} />
    </Screen>
  );
}
