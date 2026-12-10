import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { CheckRow, StatusGlyph } from '@/components/CheckRow';
import { LevelMeter } from '@/components/home/IdentityCard';
import { BadgeCheck, IdCard, type ShieldCheck } from '@/components/icons';
import { TxLink } from '@/components/TxLink';
import { Body, Screen, Spinner, Title, Value } from '@/components/ui';
import { country } from '@/certificate/country';
import { decryptOwnFields, listPassportCertificates } from '@/certificate/decrypt';
import { documentCells, documentChecks, levelSummary, type DocCell, type DocCheck, type LevelSummary } from '@/certificate/detail';
import { chain } from '@/config';
import { TESTNET_LABEL } from '@/flow/explorer';
import { didStore } from '@/platform/didStore';
import { loadWallet } from '@/platform/wallet';

type Loaded = {
  /** Signed by the holder's own wallet (Settings > Testing): the DID is a local did:key from the certificate. */
  selfSigned: boolean;
  title: string;
  did: string | null;
  issuanceTxid: string | null;
  documentTxid: string | null;
  summary: LevelSummary;
  cells: DocCell[];
  checks: { optical: DocCheck[]; chip: DocCheck[] };
};

/**
 * One passport certificate, laid out after the prototype's documents/[id] screen
 * (components/result/assertion-result.tsx): what it is worth, the document's details, every
 * check with what it means, then the DID and serial. The fields are encrypted for the holder:
 * decrypted here, held in component state only, and dropped when the screen unmounts.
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
        const cert = (await listPassportCertificates(wallet)).find((c) => c.serialNumber === serial);
        if (cert === undefined) throw new Error('missing');
        const fields = await decryptOwnFields(wallet, cert);
        const selfSigned = fields.paResult === 'self-signed';
        const state = selfSigned ? null : await didStore.load();
        const done = state?.stage === 'done' ? state : null;
        if (!cancelled) {
          setData({
            selfSigned,
            title: fields.issuingState ? `${country(fields.issuingState).name} passport` : 'Passport',
            did: selfSigned ? (fields.holderDid ?? null) : (done?.did ?? null),
            issuanceTxid: done?.issuanceTxid ?? null,
            documentTxid: done?.documentTxid ?? null,
            summary: levelSummary(fields),
            cells: documentCells(fields),
            checks: documentChecks(fields, new Date()),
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
      <Title>{data?.title ?? 'Passport certificate'}</Title>
      {data === null && error === null && <Spinner />}
      {error !== null && <Body tone="error">{error}</Body>}
      {data !== null && (
        <View className="gap-7">
          <Summary summary={data.summary} />

          <Section icon={IdCard} title="Document">
            <View className="flex-row flex-wrap rounded-2xl border border-border bg-card px-4 pt-4">
              {data.cells.map((c) => (
                <View key={c.label} className="mb-3 w-1/2 pr-3">
                  <Text className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{c.label}</Text>
                  {/* Never truncated: these are the values to check against the passport in hand. */}
                  <Text className="mt-0.5 text-[15px] text-foreground">
                    {c.flag !== undefined ? `${c.flag}  ` : ''}
                    {c.value}
                  </Text>
                </View>
              ))}
            </View>
            <Text className="px-1 text-[12px] text-muted-foreground">Only you can read these details.</Text>
          </Section>

          <Section icon={IdCard} title="Document verification">
            <Group label="Optical">
              <Rows checks={data.checks.optical} />
            </Group>
            <Group label="RFID chip">
              <ChipSummary checks={data.checks.chip} />
              <View className="-mx-4 mt-4 border-t border-border px-4">
                <Rows checks={data.checks.chip} />
              </View>
            </Group>
          </Section>

          <Section icon={BadgeCheck} title="Certificate">
            <View className="gap-1.5 rounded-2xl border border-border bg-card p-4">
              <Text className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Your DID</Text>
              {data.did === null ? <Body tone="muted">Not available on this phone.</Body> : <Value>{data.did}</Value>}
              {data.selfSigned ? (
                <Body tone="muted">Self-signed: a local did:key, not on the blockchain</Body>
              ) : (
                chain() === 'test' && <Body tone="muted">{TESTNET_LABEL}</Body>
              )}
              {data.issuanceTxid !== null && <TxLink label="Created" txid={data.issuanceTxid} />}
              {data.documentTxid !== null && <TxLink label="Published" txid={data.documentTxid} />}
            </View>
            <Value small>Serial number: {serial}</Value>
          </Section>
        </View>
      )}
    </Screen>
  );
}

/** What the certificate is worth and what it rests on. A self-signed one has no level, so no meter, and a dashed edge as on Home. */
function Summary({ summary: s }: { summary: LevelSummary }) {
  return (
    <View className={s.level === null ? 'gap-3 rounded-2xl border border-dashed border-border p-4' : 'gap-3 rounded-2xl border border-border bg-card p-4'}>
      <Text className="font-heading text-lg font-semibold text-foreground">{s.title}</Text>
      {s.level !== null && <LevelMeter level={s.level} showLabel={false} />}
      <Text className="text-[13px] leading-relaxed text-muted-foreground">{s.meaning}</Text>
      <Text className="text-[13px] leading-relaxed text-muted-foreground">{s.evidence}</Text>
      {s.goodUntil !== null && <Text className="text-[13px] leading-relaxed text-muted-foreground">{s.goodUntil}</Text>}
    </View>
  );
}

function Section({ icon: Icon, title, children }: { icon: typeof ShieldCheck; title: string; children: ReactNode }) {
  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-2">
        <Icon className="text-muted-foreground" size={16} />
        <Text className="font-heading text-lg font-semibold text-foreground">{title}</Text>
      </View>
      {children}
    </View>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="gap-1.5">
      <Text className="text-[13px] font-medium text-muted-foreground">{label}</Text>
      <View className="rounded-2xl border border-border bg-card px-4 pt-1">{children}</View>
    </View>
  );
}

function Rows({ checks }: { checks: DocCheck[] }) {
  return (
    <>
      {checks.map((c, i) => (
        <CheckRow key={c.label} check={c} last={i === checks.length - 1} />
      ))}
    </>
  );
}

/** The chip protocols at a glance, as on the prototype. The rows below carry what each one means. */
function ChipSummary({ checks }: { checks: DocCheck[] }) {
  return (
    <View className="flex-row flex-wrap justify-between gap-y-3 pt-3" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {checks.map((c) => (
        <View key={c.code} className="items-center gap-1.5">
          <View
            className={`size-9 items-center justify-center rounded-full ${
              c.status === 'pass' ? 'bg-positive/15' : c.status === 'fail' ? 'bg-destructive/15' : 'bg-secondary'
            }`}
          >
            <StatusGlyph status={c.status} size={16} />
          </View>
          <Text className="text-[11px] font-semibold tracking-wide text-muted-foreground">{c.code}</Text>
        </View>
      ))}
    </View>
  );
}
