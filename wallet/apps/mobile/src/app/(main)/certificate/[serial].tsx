import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { CheckRow } from '@/components/CheckRow';
import { TxLink } from '@/components/TxLink';
import { Body, Card, Label, Screen, Spinner, Title, Value } from '@/components/ui';
import { decryptOwnFields, listPassportCertificates } from '@/certificate/decrypt';
import { CHECK_ROWS, SELF_CHECK_ROWS, fieldRows, type FieldRow } from '@/certificate/display';
import { chain } from '@/config';
import { TESTNET_LABEL } from '@/flow/explorer';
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
    <Screen back>
      <Stack.Screen options={{ headerShown: false }} />
      <Title>Passport certificate</Title>
      {data === null && error === null && <Spinner />}
      {error !== null && <Body tone="error">{error}</Body>}
      {data !== null && (
        <>
          <View className="gap-1.5">
            <Label>Your DID</Label>
            {data.did === null ? (
              <Body tone="muted">Not available on this phone.</Body>
            ) : (
              <Value>{data.did}</Value>
            )}
            {data.selfSigned ? (
              <Body tone="muted">Self-signed: a local did:key, not on the blockchain</Body>
            ) : (
              chain() === 'test' && <Body tone="muted">{TESTNET_LABEL}</Body>
            )}
            {data.issuanceTxid !== null && <TxLink label="Created" txid={data.issuanceTxid} />}
            {data.documentTxid !== null && <TxLink label="Published" txid={data.documentTxid} />}
          </View>

          {data.rows.length > 0 && (
            <Card>
              <Label>Only you can read these details</Label>
              {data.rows.map(r => (
                <View key={r.label} className="gap-0.5">
                  <Text className="text-[12px] text-muted-foreground">{r.label}</Text>
                  <Text className="text-[16px] text-foreground">{r.value}</Text>
                </View>
              ))}
            </Card>
          )}

          <View>
            {(data.selfSigned ? SELF_CHECK_ROWS : CHECK_ROWS).map(c => (
              <CheckRow key={c.label} check={c} />
            ))}
          </View>

          <Value small>Serial number: {serial}</Value>
        </>
      )}
    </Screen>
  );
}

