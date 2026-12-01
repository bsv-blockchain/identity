import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { decryptOwnFields, listPassportCertificates } from '@/certificate/decrypt';
import { shortSerial } from '@/certificate/display';
import { IdentityCard } from '@/components/home/IdentityCard';
import { ChevronRight, IdCard, ScanLine } from '@/components/icons';
import { AssertLogo } from '@/components/welcome/AssertLogo';
import { clearFlow } from '@/flow/useFlowStore';
import { settlePendingQuietly, takeDroppedNotice } from '@/flow/sponsorPayment';
import { SCAN_NOTE, cardFromFields, type IdentityCardData } from '@/identity/card';
import { loadWallet } from '@/platform/wallet';
import { PREVIEWS } from '@/previews/content';

// Dev only. Required behind __DEV__ so release bundles drop the sheet and the test passports.
const TestPassportSheet: ((p: { open: boolean; onClose: () => void }) => React.JSX.Element) | null = __DEV__
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('@/dev/TestPassportSheet').TestPassportSheet
  : null;

type Held = { serial: string; card: IdentityCardData };

/**
 * Home, laid out after the prototype's app/(app)/page.tsx: the identity card, the one primary
 * action, then what hangs off it. Its handles, waiting requests, activity and tab bar are left
 * out: 0.1 has none of them. The (main) layout has already checked the backup gate.
 *
 * Certificate fields are decrypted here for the card and held in component state only.
 */
export default function Home() {
  const [identityKey, setIdentityKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState(false);
  const [held, setHeld] = useState<Held[] | null>(null);
  const [picking, setPicking] = useState(false);

  // Back on home means the passport flow finished or was abandoned: drop its in-memory data.
  useFocusEffect(
    useCallback(() => {
      clearFlow();
      if (takeDroppedNotice()) setNotice(true);
      // List again on every return, so a certificate issued by the flow shows up without a relaunch.
      let cancelled = false;
      (async () => {
        const { wallet } = await loadWallet();
        const certs = await listPassportCertificates(wallet);
        const out: Held[] = [];
        for (const c of certs) {
          const fields = await decryptOwnFields(wallet, c).catch(() => ({}));
          out.push({ serial: c.serialNumber, card: cardFromFields(fields) });
        }
        if (!cancelled) setHeld(out);
      })().catch(() => {
        // The wallet error, if any, is already shown by the effect below.
      });
      return () => {
        cancelled = true;
      };
    }, [])
  );

  useEffect(() => {
    loadWallet()
      .then(({ wallet }) => {
        // A sponsor payment left by a kill mid-flow: best effort here, the flow screens retry it too.
        settlePendingQuietly(wallet).then(() => {
          if (takeDroppedNotice()) setNotice(true);
        });
        return wallet.getPublicKey({ identityKey: true });
      })
      .then(({ publicKey }) => setIdentityKey(publicKey))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not open your wallet.'));
  }, []);

  const ready = identityKey !== null && held !== null;
  // The card shows the last certificate listed; with more than one (dev reruns) the others are under Documents.
  const current = held !== null && held.length > 0 ? held[held.length - 1]! : null;
  const scan = () => (TestPassportSheet !== null ? setPicking(true) : router.push('/flow/scan'));

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView overScrollMode="never" contentContainerClassName="gap-6 px-4 pb-10 pt-4">
        <View className="h-9 flex-row items-center">
          <AssertLogo />
        </View>

        {error !== null && <Text className="text-[13px] text-destructive">{error}</Text>}
        {notice && <Text className="text-[13px] text-muted-foreground">A sponsorship payment couldn&apos;t be added to this wallet.</Text>}

        {ready && <IdentityCard card={current?.card ?? null} />}

        {ready && (
          <View className="gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={scan}
              className={
                current === null
                  ? 'h-[52px] flex-row items-center justify-center gap-2 rounded-full bg-bolt active:opacity-90'
                  : 'h-[52px] flex-row items-center justify-center gap-2 rounded-full border border-border bg-card active:bg-secondary'
              }
            >
              <ScanLine className={current === null ? 'text-bolt-foreground' : 'text-foreground'} size={18} />
              <Text className={current === null ? 'text-base font-semibold text-bolt-foreground' : 'text-base font-semibold text-foreground'}>
                {current === null ? 'Scan a document' : 'Scan another document'}
              </Text>
            </Pressable>
            {current === null && <Text className="px-1 pt-1 text-[13px] leading-relaxed text-muted-foreground">{SCAN_NOTE}</Text>}
          </View>
        )}

        {held !== null && held.length > 0 && (
          <View className="gap-2">
            <SectionHeader title="Documents" />
            {[...held].reverse().map(({ serial, card }) => (
              <Pressable
                key={serial}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/certificate/[serial]', params: { serial: encodeURIComponent(serial) } })}
                className="flex-row items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 active:bg-secondary"
              >
                <View className="size-8 items-center justify-center rounded-lg bg-secondary">
                  <IdCard className="text-foreground" size={16} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-medium text-foreground" numberOfLines={1}>
                    {card.document} certificate
                  </Text>
                  <Text className="text-[12px] text-muted-foreground" numberOfLines={1}>
                    {shortSerial(serial)}
                  </Text>
                </View>
                <ChevronRight className="text-muted-foreground" size={16} />
              </Pressable>
            ))}
          </View>
        )}

        <View className="gap-2">
          <SectionHeader title="Coming later" />
          {PREVIEWS.map((p) => (
            <Pressable
              key={p.key}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/previews/[key]', params: { key: p.key } })}
              className="flex-row items-center gap-3 rounded-2xl border border-dashed border-border px-4 py-3 active:bg-secondary/40"
            >
              <Text className="min-w-0 flex-1 text-[13px] font-medium text-muted-foreground">{p.title}</Text>
              <ChevronRight className="text-muted-foreground" size={16} />
            </Pressable>
          ))}
        </View>

        {/* Dev builds show the identity key on screen (never logged) for the relaunch check in docs/release-0.1-checklist.md. */}
        {__DEV__ && identityKey !== null && (
          <Text selectable className="px-1 text-[11px] text-muted-foreground">
            Identity key: {identityKey}
          </Text>
        )}
      </ScrollView>
      {TestPassportSheet !== null && <TestPassportSheet open={picking} onClose={() => setPicking(false)} />}
    </SafeAreaView>
  );
}

function SectionHeader({ title }: { title: string }) {
  return (
    <View className="px-1">
      <Text className="font-heading text-lg font-semibold text-foreground">{title}</Text>
    </View>
  );
}
