import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, TextInput, View } from 'react-native';
import { ChevronLeft } from '@/components/icons';
import { Page } from '@/components/Page';
import { useTheme } from '@/components/ui';
import { certifierLabel, certifierUrlProblem, type Certifier } from '@/issuer/certifierChoice';
import { fetchCertifierKey } from '@/issuer/mode';
import { loadCertifier, saveCertifier } from '@/platform/certifierStore';

type Kind = 'none' | 'certifier';

/**
 * Settings > Testing > Certifier: none (certificates are self-signed), or a certifier the tester
 * runs, such as services/certifier behind their own HTTPS tunnel. Its identity key is read from
 * /health and shown for the tester to check against the key the certifier logged at startup.
 */
export default function CertifierScreen() {
  const t = useTheme();
  const [current, setCurrent] = useState<Certifier | null | undefined>(undefined);
  const [kind, setKind] = useState<Kind>('none');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadCertifier().then((c) => {
      setCurrent(c);
      setKind(c === null ? 'none' : 'certifier');
      setUrl(c?.url ?? '');
    });
  }, []);

  const save = async () => {
    if (current === undefined) return;
    if (kind === 'none') {
      await saveCertifier(null);
      router.back();
      return;
    }
    const address = url.trim().replace(/\/+$/, '');
    const problem = certifierUrlProblem(address);
    if (problem !== null) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    const identityKey = await fetchCertifierKey(address);
    setBusy(false);
    if (identityKey === null) {
      setError(`No certifier answered at ${new URL(address).host}. Check it's running, the tunnel is up and the address is right.`);
      return;
    }
    const next = { url: address, identityKey };
    if (current !== null && current.url === next.url && current.identityKey === next.identityKey) {
      router.back();
      return;
    }
    Alert.alert(
      'Use this certifier?',
      `${certifierLabel(next)} reports the identity key:\n\n${identityKey}\n\nCheck it matches the key the certifier logged when it started (server.started).`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Use it',
          onPress: () => {
            void saveCertifier(next).then(() => router.back());
          },
        },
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
        <Text className="font-heading text-[28px] font-semibold text-foreground">Certifier</Text>
        <Text className="text-[14px] leading-relaxed text-muted-foreground">
          The service that checks your passport and issues the certificate. Without one, certificates are self-signed and nothing leaves this phone.
        </Text>
      </View>

      <View className="flex-row rounded-full bg-secondary p-1">
        {(
          [
            { value: 'none', label: 'None' },
            { value: 'certifier', label: 'My certifier' },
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

      {kind === 'certifier' && (
        <View className="gap-2">
          <Text className="text-[13px] font-semibold text-foreground">Certifier address</Text>
          <TextInput
            value={url}
            onChangeText={(v) => {
              setUrl(v);
              setError(null);
            }}
            placeholder="https://certifier.example.com"
            placeholderTextColor={t.onSurfaceMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            inputMode="url"
            className="rounded-xl border border-border bg-card px-3 py-2.5 text-[14px] text-foreground"
          />
          <Text className="text-[12px] leading-relaxed text-muted-foreground">
            Your passport details are sent to this certifier. Use one you run yourself, on testnet. It needs https on a public hostname: with a real
            passport, use a tunnel that ends https on your own machine, not one that decrypts traffic on the way. The certifier also needs your wallet on a
            storage server (Wallet storage).
          </Text>
        </View>
      )}

      {error !== null && <Text className="text-[13px] text-destructive">{error}</Text>}

      <Pressable
        accessibilityRole="button"
        disabled={busy || current === undefined}
        onPress={() => void save()}
        className="h-11 items-center justify-center rounded-full bg-bolt active:opacity-90"
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Text className="text-[15px] font-semibold text-white">Save</Text>}
      </Pressable>
    </Page>
  );
}
