import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, TextInput, View } from 'react-native';
import { ChevronLeft } from '@/components/icons';
import { Page } from '@/components/Page';
import { useTheme } from '@/components/ui';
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
  const t = useTheme();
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
    <Page contentContainerClassName="gap-5 px-4 pb-10 pt-4">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => router.back()}
        className="size-9 items-center justify-center rounded-full bg-secondary/80"
      >
        <ChevronLeft className="text-foreground" size={18} />
      </Pressable>
      <View className="gap-2">
        <Text className="font-heading text-[28px] font-semibold text-foreground">Wallet storage</Text>
        <Text className="text-[14px] leading-relaxed text-muted-foreground">
          Where your wallet keeps its certificates. Your key never leaves this phone either way. Self-signed certificates work on this phone; the certifier needs
          a storage server.
        </Text>
      </View>

      <View className="flex-row rounded-full bg-secondary p-1">
        {(
          [
            { value: 'local', label: 'On this phone' },
            { value: 'remote', label: 'Storage server' },
          ] as const
        ).map((o) => (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: kind === o.value }}
            onPress={() => {
              setKind(o.value);
              setError(null);
            }}
            className={kind === o.value ? 'flex-1 items-center rounded-full bg-card py-1.5' : 'flex-1 items-center rounded-full py-1.5'}
          >
            <Text className={kind === o.value ? 'text-[13px] font-semibold text-foreground' : 'text-[13px] font-medium text-muted-foreground'}>{o.label}</Text>
          </Pressable>
        ))}
      </View>

      {kind === 'remote' && (
        <View className="gap-2">
          <Text className="text-[13px] font-semibold text-foreground">Server address</Text>
          <TextInput
            value={url}
            onChangeText={(v) => {
              setUrl(v);
              setError(null);
            }}
            placeholder="https://storage.example.com"
            placeholderTextColor={t.onSurfaceMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            inputMode="url"
            className="rounded-xl border border-border bg-card px-3 py-2.5 text-[14px] text-foreground"
          />
          <Text className="text-[12px] leading-relaxed text-muted-foreground">
            A wallet-infra storage server on testnet. It must use https; plain http only works for localhost (on the Android emulator, run adb reverse tcp:8098
            tcp:8098 and use http://localhost:8098).
          </Text>
        </View>
      )}

      {error !== null && <Text className="text-[13px] text-destructive">{error}</Text>}

      <Pressable
        accessibilityRole="button"
        disabled={busy || current === null}
        onPress={save}
        className="h-11 items-center justify-center rounded-full bg-bolt active:opacity-90"
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Text className="text-[15px] font-semibold text-white">Save</Text>}
      </Pressable>
    </Page>
  );
}
