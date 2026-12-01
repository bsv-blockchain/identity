import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PASSPORT_CERT_TYPE } from 'identity-core';
import { PreviewBadge } from '@/components/PreviewBadge';
import { Button, Screen, useTheme } from '@/components/ui';
import { shortSerial } from '@/certificate/display';
import { certifierIdentityKey } from '@/config';
import { PREVIEWS } from '@/previews/content';
import { clearFlow } from '@/flow/useFlowStore';
import { settlePendingQuietly, takeDroppedNotice } from '@/flow/sponsorPayment';
import { loadWallet } from '@/platform/wallet';

// Dev only. Required behind __DEV__ so release bundles drop the component and the test passports.
const DevTestPassports: (() => React.JSX.Element) | null = __DEV__
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('@/dev/DevTestPassports').DevTestPassports
  : null;

// Home route. The (main) layout has already checked the backup gate.
export default function Home() {
  const t = useTheme();
  const [identityKey, setIdentityKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState(false);
  const [serials, setSerials] = useState<string[] | null>(null);

  // Back on home means the passport flow finished or was abandoned: drop its in-memory data.
  useFocusEffect(
    useCallback(() => {
      clearFlow();
      if (takeDroppedNotice()) setNotice(true);
      // List again on every return, so a certificate issued by the flow shows up without a relaunch.
      let cancelled = false;
      loadWallet()
        .then(({ wallet }) => wallet.listCertificates({ certifiers: [certifierIdentityKey()], types: [PASSPORT_CERT_TYPE] }))
        .then(({ certificates }) => {
          if (!cancelled) setSerials(certificates.map(c => c.serialNumber));
        })
        .catch(() => {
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

  return (
    <Screen>
      <Text style={{ fontFamily: 'Chillax', fontSize: 28, color: t.onSurface }}>Assert</Text>
      {error !== null && <Text style={{ fontFamily: 'Chillax', color: t.error }}>{error}</Text>}
      {notice && (
        <Text style={{ fontFamily: 'Chillax', color: t.onSurfaceMuted }}>A sponsorship payment couldn&apos;t be added to this wallet.</Text>
      )}
      {/* Dev builds show the identity key on screen (never logged) for the relaunch check in docs/release-0.1-checklist.md. */}
      {__DEV__ && identityKey !== null && (
        <Text selectable style={{ fontFamily: 'Chillax', fontSize: 12, color: t.onSurfaceMuted }}>
          Identity key: {identityKey}
        </Text>
      )}

      {serials !== null && serials.length > 0 && (
        <View style={{ gap: 8 }}>
          <Text style={{ fontFamily: 'Chillax', fontSize: 13, color: t.onSurfaceMuted }}>Your certificates</Text>
          {serials.map(serial => (
            <Pressable
              key={serial}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/certificate/[serial]', params: { serial: encodeURIComponent(serial) } })}
              style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 12, padding: 16, gap: 4 }}
            >
              <Text style={{ fontFamily: 'Chillax', fontSize: 17, color: t.onSurface }}>Passport certificate</Text>
              <Text style={{ fontFamily: 'Chillax', fontSize: 12, color: t.onSurfaceMuted }}>{shortSerial(serial)}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {identityKey !== null && (
        <Button label="Verify my passport" onPress={() => router.push('/flow/scan')} />
      )}
      {DevTestPassports !== null && identityKey !== null && <DevTestPassports />}

      <View style={{ gap: 8, marginTop: 8 }}>
        <Text style={{ fontFamily: 'Chillax', fontSize: 13, color: t.onSurfaceMuted }}>Coming later</Text>
        {PREVIEWS.map(p => (
          <Pressable
            key={p.key}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/previews/[key]', params: { key: p.key } })}
            style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: t.border, borderRadius: 12, padding: 16, gap: 8, opacity: 0.7 }}
          >
            <PreviewBadge />
            <Text style={{ fontFamily: 'Chillax', fontSize: 16, color: t.onSurface }}>{p.title}</Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
