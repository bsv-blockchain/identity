import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { InfoButton } from '@/components/InfoButton';
import { costInfo } from '@/flow/setupCopy';
import { Group } from '@/components/Group';
import { Page } from '@/components/Page';
import { Details } from '@/components/Section';
import { DeleteWalletSheet } from '@/settings/DeleteWalletSheet';
import { copiedToast } from '@/components/Toast';
import { Segmented, Title } from '@/components/ui';
import { haptic } from '@/platform/haptics';
import { BadgeCheck, ChevronRight, Copy, ImageOff, KeyRound, LifeBuoy, Moon, PlayCircle, RotateCcw, ShieldQuestion, Trash2, type ShieldCheck } from '@/components/icons';
import { cardStatus } from '@/components/home/IdentityCard';
import { useDiscreet } from '@/identity/discreet';
import { loadPhotoChoice, savePhotoChoice, turnPhotoOff, type PhotoChoice } from '@/identity/photoChoice';
import { currentOf, useHeldCertificates } from '@/identity/useHeldCertificates';
import { certifierLabel, type Certifier } from '@/issuer/certifierChoice';
import { checkCertifierHealth, effectiveIssuer, issuerToggle, type Health, type IssuerMode } from '@/issuer/mode';
import { loadAppearance, saveAppearance } from '@/platform/appearance';
import { loadCertifier } from '@/platform/certifierStore';
import { loadIssuerMode, saveIssuerMode } from '@/platform/issuerStore';
import { currentPolicy, type VaultPolicy } from '@/platform/keyVault';
import { DEGRADED_COPY } from '@/onboarding/restore';
import { loadWallet } from '@/platform/wallet';
import { APPEARANCES, PHOTO_OFF_COPY, PHOTO_ON_COPY, maskKey, settingsFooter, type Appearance } from '@/settings/content';

/**
 * Settings, ported from the prototype's app/(app)/settings/page.tsx: grouped lists with
 * recovery first. Rows for features 0.1 lacks (devices, who can check you, a passcode before
 * sharing) are left out rather than shown dead.
 */
export default function SettingsScreen() {
  // Bumped after the photo is removed, so the card here updates without leaving the screen.
  const [photoRemoved, setPhotoRemoved] = useState(0);
  const hidden = useDiscreet();
  const listing = useHeldCertificates(photoRemoved);
  const held = listing && listing !== 'failed' ? listing.cards : null;
  // Whether the photo is read and kept for the card (asked before the first chip read).
  const [photoChoice, setPhotoChoice] = useState<PhotoChoice | null>(null);
  const current = currentOf(held);
  const [identityKey, setIdentityKey] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState(false);
  const [appearance, setAppearance] = useState<Appearance>('system');
  const [confirming, setConfirming] = useState(false);
  const [issuer, setIssuer] = useState<IssuerMode>('self');
  const [health, setHealth] = useState<Health>('unknown');
  const [policy, setPolicy] = useState<VaultPolicy | null>(null);
  // undefined until loaded; null when none is set.
  const [certifier, setCertifier] = useState<Certifier | null | undefined>(undefined);
  const configured = certifier != null;
  const toggle = issuerToggle(configured, health);
  // Locked means self-signed, whatever was stored: the flow does the same (currentIssuer).
  const shownIssuer: IssuerMode = toggle.enabled ? effectiveIssuer(issuer, configured) : 'self';

  // Tabs stay mounted, so check again every time Settings is shown.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      loadPhotoChoice().then((c) => live && setPhotoChoice(c), () => undefined);
      loadIssuerMode().then((m) => {
        if (live) setIssuer(m);
      });
      currentPolicy().then((p) => {
        if (live) setPolicy(p);
      });
      // Here rather than at mount: a restore may have just replaced the wallet.
      loadWallet()
        .then(({ wallet }) => wallet.getPublicKey({ identityKey: true }))
        .then(({ publicKey }) => live && setIdentityKey(publicKey))
        .catch(() => {});
      // Here too: Certifier may have just been changed.
      loadCertifier().then((c) => {
        if (!live) return;
        setCertifier(c);
        if (c === null) {
          setHealth('unknown');
          return;
        }
        setHealth('checking');
        checkCertifierHealth(c.url).then((up) => {
          if (live) setHealth(up ? 'up' : 'down');
        });
      });
      return () => {
        live = false;
        setIdentityKey(null);
        setShowKey(false);
      };
    }, [setIssuer, setShowKey])
  );

  useEffect(() => {
    loadAppearance().then(setAppearance);
  }, []);

  // On: read and kept from the next scan. Off: never read, and the kept photo goes now.
  const togglePhoto = () =>
    photoChoice === 'keep'
      ? Alert.alert(PHOTO_OFF_COPY.title, PHOTO_OFF_COPY.body, [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Turn off',
            style: 'destructive',
            onPress: () => {
              // The photo goes first; Off is recorded only once it is gone, so a failure leaves On to try again.
              turnPhotoOff().then(
                () => {
                  setPhotoChoice('skip');
                  setPhotoRemoved((n) => n + 1);
                },
                (e: unknown) => Alert.alert('Passport photo', e instanceof Error ? e.message : "The photo couldn't be removed.")
              );
            },
          },
        ])
      : void savePhotoChoice('keep').then(() => {
          setPhotoChoice('keep');
          Alert.alert(PHOTO_ON_COPY.title, PHOTO_ON_COPY.body);
        });

  return (
    <Page edges={['top']} contentContainerClassName="gap-8 px-5 pb-14 pt-4">
        <Title>Settings</Title>

        {/* who: an open header, not another card */}
        <View className="flex-row items-center gap-4 px-1">
          <View className="size-14 items-center justify-center rounded-full bg-secondary">
            <Text textBreakStrategy="balanced" className="font-heading text-headline font-semibold text-foreground">{hidden ? '••' : current?.card.initials ?? '?'}</Text>
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-headline font-semibold text-foreground" numberOfLines={1}>
              {hidden ? 'Details hidden' : current?.card.name ?? (!listing ? 'Checking cards…' : listing === 'failed' || (listing && listing.unreadable.length) ? 'Cards need a check' : 'No passport yet')}
            </Text>
            <Text className="text-footnote text-muted-foreground" numberOfLines={current !== null ? 1 : 2}>
              {hidden ? 'Change this in Privacy' : current !== null ? current.card.document : 'View your cards in Identity.'}
            </Text>
          </View>
          {current !== null ? (
            !hidden && <View className="max-w-[42%] rounded-2xl bg-secondary px-3 py-2">
              <Text className="text-center text-caption font-semibold text-muted-foreground">{cardStatus(current.card).name}</Text>
            </View>
          ) : (
            held !== null && (
              <Pressable accessibilityRole="button" onPress={() => router.navigate('/')} hitSlop={8} className="rounded-full bg-bolt/10 px-3.5 py-1.5 active:bg-bolt/20">
                <Text className="text-footnote font-semibold text-bolt">Identity</Text>
              </Pressable>
            )
          )}
        </View>

        <Group title="Backup and restore">
          <Row icon={LifeBuoy} title="Recovery" onPress={() => router.push('/recovery-progress')} />
          <Row icon={RotateCcw} title="Restore a wallet" onPress={() => router.push('/(onboarding)/recover')} />
        </Group>

        <Group title="Privacy" footer={policy === 'degraded' ? DEGRADED_COPY : undefined}>
          <Row icon={ShieldQuestion} title="Privacy and sharing" onPress={() => router.push('/privacy')} />
          <Row icon={LifeBuoy} title="Help centre" onPress={() => router.push('/help')} />
          <Row
            icon={ImageOff}
            title="Passport photo"
            onPress={togglePhoto}
            value={<Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">{photoChoice === 'keep' ? 'On' : 'Off'}</Text>}
          />
          <Row
            icon={KeyRound}
            title="Identity key"
            onPress={() => hidden ? router.push('/privacy') : setShowKey((v) => !v)}
            value={<Text className="text-caption text-muted-foreground">{hidden ? 'Hidden' : identityKey === null ? '…' : maskKey(identityKey)}</Text>}
          />
          {!hidden && showKey && identityKey !== null && (
            // Never truncated once shown: a key you cannot read in full is a key you cannot check.
            <View className="flex-row items-start gap-2 px-4 pb-3.5">
              <Text selectable className="min-w-0 flex-1 rounded-xl bg-secondary/60 px-3 py-2.5 text-caption text-foreground">
                {identityKey}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={copied ? 'Key copied' : 'Copy the key'}
                onPress={async () => {
                  await Clipboard.setStringAsync(identityKey);
                  void haptic.tap();
                  copiedToast('Identity key copied');
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="size-9 items-center justify-center rounded-full active:bg-secondary"
              >
                <Copy className={copied ? 'text-positive' : 'text-muted-foreground'} size={16} />
              </Pressable>
            </View>
          )}
        </Group>

        <Group title="App">
          <View className="gap-3.5 px-4 py-3.5">
            <View className="flex-row items-center gap-4">
              <RowIcon icon={Moon} />
              <Text textBreakStrategy="balanced" className="flex-1 text-body font-medium text-foreground">Appearance</Text>
            </View>
            <Segmented
              options={APPEARANCES}
              value={appearance}
              onChange={(v) => {
                setAppearance(v);
                void saveAppearance(v);
              }}
            />
          </View>
          <Row icon={PlayCircle} title="Replay the introduction" onPress={() => router.push('/intro')} />
        </Group>

        {/* Testing and dev phase only: who issues the passport certificate. */}
        <Details icon={ShieldQuestion} title="Testing and issuer settings">
          <Group>
            <Row
              icon={ShieldQuestion}
              title="Certifier"
              onPress={() => router.push('/certifier')}
              value={
                <Text className="max-w-[45%] text-footnote text-muted-foreground" numberOfLines={1}>
                  {certifier === undefined ? '…' : certifierLabel(certifier)}
                </Text>
              }
            />
            <View className="gap-3.5 px-4 py-3.5">
              <View className="flex-row items-center gap-4">
                <RowIcon icon={BadgeCheck} />
                <Text textBreakStrategy="balanced" className="flex-1 text-body font-medium text-foreground">Certificate issuer</Text>
                {toggle.hint !== null && (
                  <Pressable accessibilityRole="button" accessibilityLabel="Why is this locked?" onPress={() => Alert.alert('Certificate issuer', toggle.hint ?? '')} hitSlop={8}>
                    <Text textBreakStrategy="balanced" className="text-footnote font-semibold text-bolt">Why?</Text>
                  </Pressable>
                )}
              </View>
              <Segmented
                options={[
                  { value: 'self', label: 'Self-signed' },
                  { value: 'certifier', label: 'Certifier' },
                ]}
                value={shownIssuer}
                disabled={!toggle.enabled}
                onChange={(v) => {
                  if (!toggle.enabled) {
                    Alert.alert('Certificate issuer', toggle.hint ?? '');
                    return;
                  }
                  setIssuer(v);
                  void saveIssuerMode(v);
                }}
              />
              {shownIssuer === 'certifier' && <InfoButton showTitle title="Who pays for my digital ID?" body={costInfo.body} />}
            </View>
          </Group>
        </Details>
        <Group title="Wallet on this phone" footer={settingsFooter()}>
          <Row icon={Trash2} title="Delete wallet from this phone" destructive onPress={() => setConfirming(true)} />
        </Group>

      {confirming && <DeleteWalletSheet onClose={() => setConfirming(false)} />}
    </Page>
  );
}

/** A row's icon: plain, no tile behind it, so the list reads as text first. */
function RowIcon({ icon: Icon, destructive }: { icon: typeof ShieldCheck; destructive?: boolean }) {
  return <Icon className={destructive ? 'text-destructive' : 'text-muted-foreground'} size={20} strokeWidth={1.8} />;
}

function Row({
  icon,
  title,
  value,
  onPress,
  destructive,
}: {
  icon: typeof ShieldCheck;
  title: string;
  value?: ReactNode;
  onPress?: () => void;
  destructive?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-[56px] flex-row items-center gap-4 rounded-3xl px-4 py-3.5 active:bg-secondary/60">
      <RowIcon icon={icon} destructive={destructive} />
      <Text className={destructive ? 'min-w-0 flex-1 text-body font-medium text-destructive' : 'min-w-0 flex-1 text-body font-medium text-foreground'}>
        {title}
      </Text>
      {value}
      {onPress !== undefined && !destructive && <ChevronRight className="text-muted-foreground/60" size={18} />}
    </Pressable>
  );
}
