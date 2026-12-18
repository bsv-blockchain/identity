import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { CheckRow } from '@/components/CheckRow';
import { DidDetails } from '@/components/DidDetails';
import { DocumentGrid } from '@/components/DocumentGrid';
import { Group } from '@/components/Group';
import { LevelMeter } from '@/components/home/IdentityCard';
import { BadgeCheck, IdCard, ScanFace } from '@/components/icons';
import { Section } from '@/components/Section';
import { StatusBadge, StatusCard } from '@/components/StatusCard';
import { Button, Card, Screen, Title } from '@/components/ui';
import { decryptOwnFields, listPassportCertificates } from '@/certificate/decrypt';
import { documentCells, documentChecks, faceChecks, levelSummary, type DocCell, type DocCheck, type LevelSummary } from '@/certificate/detail';
import { faceCheckEnabled } from '@/config';
import { loadFaceCheck, type FaceCheckRecord } from '@/face/faceCheckStore';
import { cardFromFields, expiryLabel, expiryState, isSelfSigned } from '@/identity/card';
import { loadChipEvidence } from '@/identity/chipEvidence';
import { loadCardPhoto } from '@/identity/photoChoice';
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
  /** The passport's expiry (YYYY-MM-DD) and how it reads, for the expiry notice. */
  expires: string | null;
  goodUntil: string | null;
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
  // The opt-in face check's result, and whether a card photo is here to check against. On focus,
  // so a check run from this screen shows when it comes back.
  const [face, setFace] = useState<{ record: FaceCheckRecord | null; photo: boolean }>({ record: null, photo: false });
  useFocusEffect(
    useCallback(() => {
      let live = true;
      Promise.all([loadFaceCheck(serial), loadCardPhoto(serial)]).then(
        ([record, photo]) => live && setFace({ record, photo: photo !== null }),
        () => undefined
      );
      return () => {
        live = false;
      };
    }, [serial])
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { wallet } = await loadWallet();
        const cert = (await listPassportCertificates(wallet)).find((c) => c.serialNumber === serial);
        if (cert === undefined) throw new Error('missing');
        const fields = await decryptOwnFields(wallet, cert);
        // What the chip proved when this certificate was made; none for older certificates.
        const chip = await loadChipEvidence(serial).catch(() => null);
        const selfSigned = isSelfSigned(fields);
        const state = selfSigned ? null : await didStore.load();
        const done = state?.stage === 'done' ? state : null;
        if (!cancelled) {
          setData({
            selfSigned,
            title: cardFromFields(fields).document,
            did: selfSigned ? (fields.holderDid ?? null) : (done?.did ?? null),
            issuanceTxid: done?.issuanceTxid ?? null,
            documentTxid: done?.documentTxid ?? null,
            summary: levelSummary(fields),
            cells: documentCells(fields),
            checks: documentChecks(fields, new Date(), chip),
            expires: cardFromFields(fields).expires,
            goodUntil: cardFromFields(fields).goodUntil,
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
      {data === null && error === null && <StatusCard status="working" title="Opening your certificate" />}
      {error !== null && <StatusCard status="fail" title="Certificate not opened" text={error} />}
      {data !== null && (
        <View className="gap-7">
          <ExpiryNotice expires={data.expires} goodUntil={data.goodUntil} />
          <Summary summary={data.summary} />

          <Section icon={IdCard} title="Document">
            <DocumentGrid cells={data.cells} />
            <Text className="px-1 text-caption text-muted-foreground">Only you can read these details.</Text>
          </Section>

          <Section icon={IdCard} title="Document verification">
            <Group title="Optical">
              {data.checks.optical.map((c) => (
                <CheckRow key={c.label} check={c} />
              ))}
            </Group>
            <Group title="RFID chip">
              <ChipSummary checks={data.checks.chip} />
              {data.checks.chip.map((c) => (
                <CheckRow key={c.label} check={c} />
              ))}
            </Group>
          </Section>

          {(faceCheckEnabled() || face.record !== null) && (
            <Section icon={ScanFace} title="Biometric verification">
              <Group footer="Checked on this phone and kept as your own result. It doesn't change the level above.">
                {faceChecks(face.record).map((c) => (
                  <CheckRow key={c.label} check={c} />
                ))}
              </Group>
              {faceCheckEnabled() && face.photo && (
                <Button
                  label={face.record === null ? "Check it's you" : 'Check again'}
                  variant="secondary"
                  onPress={() => router.push({ pathname: '/flow/face-check', params: { serial: encodeURIComponent(serial) } })}
                />
              )}
            </Section>
          )}

          <Section icon={BadgeCheck} title="Certificate">
            <DidDetails
              did={data.did}
              local={data.selfSigned}
              issuanceTxid={data.issuanceTxid}
              documentTxid={data.documentTxid}
              serial={serial}
            />
          </Section>
        </View>
      )}
    </Screen>
  );
}

/** What the certificate is worth and what it rests on. A self-signed one has no level, so no meter, and a dashed edge as on Home. */
function Summary({ summary: s }: { summary: LevelSummary }) {
  return (
    <Card dashed={s.level === null}>
      <Text textBreakStrategy="balanced" className="font-heading text-headline font-semibold text-foreground">{s.title}</Text>
      {s.level !== null && <LevelMeter level={s.level} showLabel={false} />}
      <Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">{s.meaning}</Text>
      <Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">{s.evidence}</Text>
      {s.goodUntil !== null && <Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">{s.goodUntil}</Text>}
    </Card>
  );
}

/** The chip protocols at a glance, as on the prototype. The rows below carry what each one means. */
function ChipSummary({ checks }: { checks: DocCheck[] }) {
  return (
    <View className="flex-row flex-wrap justify-between gap-y-3 p-4" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {checks.map((c) => (
        <View key={c.code} className="items-center gap-1.5">
          <StatusBadge status={c.status} />
          <Text className="text-caption font-semibold tracking-wide text-muted-foreground">{c.code}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Near or past the passport's expiry: say so, and what to do about it (renew the passport, then
 * scan the new one), before the holder finds out from someone else.
 */
function ExpiryNotice({ expires, goodUntil }: { expires: string | null; goodUntil: string | null }) {
  const state = expiryState(expires, new Date());
  if (state === null || state.kind === 'valid') return null;
  return (
    <StatusCard
      status={state.kind === 'expired' ? 'fail' : 'warning'}
      title={expiryLabel(state, goodUntil)}
      text={
        state.kind === 'expired'
          ? 'This certificate is about a passport that is no longer valid. Once you have a new passport, scan it to get a new certificate.'
          : 'Once you have renewed your passport, scan the new one to get a new certificate.'
      }
    />
  );
}
