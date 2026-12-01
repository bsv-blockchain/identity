import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Text, View } from 'react-native';
import { CheckRow } from '@/components/CheckRow';
import { Body, Screen, TextButton, Title, useTheme } from '@/components/ui';
import { decryptOwnFields, listPassportCertificates } from '@/certificate/decrypt';
import { CHECK_ROWS, SELF_CHECK_ROWS, fieldRows, type FieldRow } from '@/certificate/display';
import { chain } from '@/config';
import { TESTNET_LABEL, txUrl } from '@/flow/explorer';
import { didStore } from '@/platform/didStore';
import { loadWallet } from '@/platform/wallet';

type Loaded = {
  /** Signed by the holder's own wallet (Settings > Testing): the DID is a local did:key from the certificate. */
  selfSigned: boolean;
  did: string | null;
  issuanceTxid: string | null;
  documentTxid: string | null;
  rows: FieldRow[];
};

/**
 * Result screen. The certificate fields are encrypted for the holder: they are decrypted here,
 * held in component state only, and dropped when the screen unmounts. Nothing is stored or logged.
 */
export default function CertificateScreen() {
  const t = useTheme();
  const params = useLocalSearchParams<{ serial: string }>();
  const serial = decodeURIComponent(String(params.serial));
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { wallet } = await loadWallet();
        const cert = (await listPassportCertificates(wallet)).find(c => c.serialNumber === serial);
        if (cert === undefined) throw new Error('missing');
        const decrypted = await decryptOwnFields(wallet, cert);
        const selfSigned = decrypted.paResult === 'self-signed';
        const state = selfSigned ? null : await didStore.load();
        const done = state?.stage === 'done' ? state : null;
        if (!cancelled) {
          setData({
            selfSigned,
            did: selfSigned ? (decrypted.holderDid ?? null) : (done?.did ?? null),
            issuanceTxid: done?.issuanceTxid ?? null,
            documentTxid: done?.documentTxid ?? null,
            rows: fieldRows(decrypted),
          });
        }
      } catch {
        if (!cancelled) setError("We couldn't open this certificate.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serial]);

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false }} />
      <Title>Passport certificate</Title>
      {data === null && error === null && <ActivityIndicator color={t.primary} />}
      {error !== null && <Body color={t.error}>{error}</Body>}
      {data !== null && (
        <>
          <View style={{ gap: 4 }}>
            <Text style={{ fontFamily: 'Chillax', fontSize: 13, color: t.onSurfaceMuted }}>Your DID</Text>
            {data.did === null ? (
              <Body color={t.onSurfaceMuted}>Not available on this phone.</Body>
            ) : (
              <Text selectable style={{ fontFamily: 'Chillax', fontSize: 14, color: t.onSurface }}>
                {data.did}
              </Text>
            )}
            {data.selfSigned ? (
              <Body color={t.onSurfaceMuted}>Self-signed: a local did:key, not on the blockchain</Body>
            ) : (
              chain() === 'test' && <Body color={t.onSurfaceMuted}>{TESTNET_LABEL}</Body>
            )}
            {data.issuanceTxid !== null && <TxLink label="Created" txid={data.issuanceTxid} />}
            {data.documentTxid !== null && <TxLink label="Published" txid={data.documentTxid} />}
          </View>

          {data.rows.length > 0 && (
            <View style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 16, gap: 10 }}>
              <Text style={{ fontFamily: 'Chillax', fontSize: 13, color: t.onSurfaceMuted }}>Only you can read these details</Text>
              {data.rows.map(r => (
                <View key={r.label}>
                  <Text style={{ fontFamily: 'Chillax', fontSize: 12, color: t.onSurfaceMuted }}>{r.label}</Text>
                  <Text style={{ fontFamily: 'Chillax', fontSize: 16, color: t.onSurface }}>{r.value}</Text>
                </View>
              ))}
            </View>
          )}

          <View>
            {(data.selfSigned ? SELF_CHECK_ROWS : CHECK_ROWS).map(c => (
              <CheckRow key={c.label} check={c} />
            ))}
          </View>

          <Text selectable style={{ fontFamily: 'Chillax', fontSize: 12, color: t.onSurfaceMuted }}>
            Serial number: {serial}
          </Text>
        </>
      )}
      <TextButton label="Back" onPress={() => router.back()} />
    </Screen>
  );
}

function TxLink({ label, txid }: { label: string; txid: string }) {
  const t = useTheme();
  return (
    <Text
      accessibilityRole="link"
      onPress={() => Linking.openURL(txUrl(chain(), txid))}
      style={{ fontFamily: 'Chillax', fontSize: 14, color: t.primary }}
    >
      {label}: {txid.slice(0, 10)}…{txid.slice(-6)}
    </Text>
  );
}
