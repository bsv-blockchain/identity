import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { Children, Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';
import { Alert, Modal, Pressable, Text, View } from 'react-native';
import { Page } from '@/components/Page';
import { BadgeCheck, ChevronRight, Copy, Database, KeyRound, LifeBuoy, Moon, PlayCircle, ShieldQuestion, Trash2, type ShieldCheck } from '@/components/icons';
import { CHIP_LEVEL, SELF_SIGNED } from '@/identity/card';
import { currentOf, useHeldCertificates } from '@/identity/useHeldCertificates';
import { certifierLabel, type Certifier } from '@/issuer/certifierChoice';
import { checkCertifierHealth, effectiveIssuer, issuerToggle, type Health, type IssuerMode } from '@/issuer/mode';
import { loadAppearance, saveAppearance } from '@/platform/appearance';
import { loadCertifier } from '@/platform/certifierStore';
import { loadIssuerMode, saveIssuerMode } from '@/platform/issuerStore';
import { loadStorageChoice } from '@/platform/storageStore';
import { deleteWalletFromDevice, loadWallet } from '@/platform/wallet';
import { APPEARANCES, DELETE_COPY, maskKey, settingsFooter, type Appearance } from '@/settings/content';
import { storageLabel, type StorageChoice } from '@/storage/choice';

/**
 * Settings, ported from the prototype's app/(app)/settings/page.tsx: grouped lists with
 * recovery first. Rows for features 0.1 lacks (devices, who can check you, a passcode before
 * sharing) are left out rather than shown dead.
 */
export default function SettingsScreen() {
  const held = useHeldCertificates();
  const current = currentOf(held);
  const [identityKey, setIdentityKey] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState(false);
  const [appearance, setAppearance] = useState<Appearance>('system');
  const [confirming, setConfirming] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [issuer, setIssuer] = useState<IssuerMode>('self');
  const [health, setHealth] = useState<Health>('unknown');
  const [storage, setStorage] = useState<StorageChoice | null>(null);
  // undefined until loaded; null when none is set.
  const [certifier, setCertifier] = useState<Certifier | null | undefined>(undefined);
  const configured = certifier != null;
  const remote = storage?.kind === 'remote';
  const toggle = issuerToggle(configured, health, remote);
  // Locked means self-signed, whatever was stored: the flow does the same (currentIssuer).
  const shownIssuer: IssuerMode = toggle.enabled ? effectiveIssuer(issuer, configured, remote) : 'self';

  // Tabs stay mounted, so check again every time Settings is shown.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      loadIssuerMode().then((m) => {
        if (live) setIssuer(m);
      });
      loadStorageChoice().then((c) => {
        if (live) setStorage(c);
      });
      // Here rather than at mount: Wallet storage may have just reopened the wallet.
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
      };
    }, [])
  );

  useEffect(() => {
    loadAppearance().then(setAppearance);
  }, []);

  const deleteEverything = async () => {
    setDeleteError(null);
    try {
      await deleteWalletFromDevice();
      setConfirming(false);
      router.replace('/(onboarding)/welcome');
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'Could not delete the wallet.');
    }
  };

  return (
    <Page edges={['top']} contentContainerClassName="gap-6 px-4 pb-10 pt-4">
        <Text className="font-heading text-[28px] font-semibold text-foreground">Settings</Text>

        {/* who */}
        <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4">
          <View className="size-[52px] items-center justify-center rounded-full bg-secondary">
            <Text className="font-heading text-lg font-semibold text-foreground">{current?.card.initials ?? '?'}</Text>
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-[16px] font-semibold text-foreground" numberOfLines={1}>
              {current?.card.name ?? 'No passport yet'}
            </Text>
            {current !== null && (
              <Text className="text-[13px] text-muted-foreground" numberOfLines={1}>
                {current.card.document}
              </Text>
            )}
          </View>
          {current !== null ? (
            <View
              className="rounded-full bg-secondary px-2 py-0.5"
              accessibilityLabel={current.card.selfSigned ? SELF_SIGNED.name : `Level ${CHIP_LEVEL.level}, ${CHIP_LEVEL.name}`}
            >
              <Text className="text-[11px] font-semibold text-muted-foreground">{current.card.selfSigned ? 'Self' : `L${CHIP_LEVEL.level}`}</Text>
            </View>
          ) : (
            held !== null && (
              <Pressable accessibilityRole="button" onPress={() => router.navigate('/')}>
                <Text className="text-[13px] font-semibold text-bolt">Verify</Text>
              </Pressable>
            )
          )}
        </View>

        {/* recovery first: the one setting that decides whether a lost phone is a bad day or a lost identity */}
        <Group>
          <Row
            icon={LifeBuoy}
            title="Recovery phrase"
            onPress={() => router.push('/recovery-phrase')}
            value={
              <View className="flex-row items-center gap-1.5">
                <View className="size-2 rounded-full bg-positive" />
                <Text className="text-[13px] text-muted-foreground">Backed up</Text>
              </View>
            }
          />
        </Group>

        <Group title="Privacy">
          <Row
            icon={KeyRound}
            title="Identity key"
            onPress={() => setShowKey((v) => !v)}
            value={<Text className="text-[12px] text-muted-foreground">{identityKey === null ? '…' : maskKey(identityKey)}</Text>}
          />
          {showKey && identityKey !== null && (
            // Never truncated once shown: a key you cannot read in full is a key you cannot check.
            <View className="flex-row items-start gap-2 px-4 pb-3.5">
              <Text selectable className="min-w-0 flex-1 rounded-xl bg-secondary/60 px-3 py-2.5 text-[12px] leading-relaxed text-foreground">
                {identityKey}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={copied ? 'Key copied' : 'Copy the key'}
                onPress={async () => {
                  await Clipboard.setStringAsync(identityKey);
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
          <View className="gap-3 px-4 py-3">
            <View className="flex-row items-center gap-3">
              <RowIcon icon={Moon} />
              <Text className="flex-1 text-[15px] font-medium text-foreground">Appearance</Text>
            </View>
            <View className="flex-row rounded-full bg-secondary p-1">
              {APPEARANCES.map((a) => (
                <Pressable
                  key={a.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: appearance === a.value }}
                  onPress={() => {
                    setAppearance(a.value);
                    void saveAppearance(a.value);
                  }}
                  className={appearance === a.value ? 'flex-1 items-center rounded-full bg-card py-1.5' : 'flex-1 items-center rounded-full py-1.5'}
                >
                  <Text className={appearance === a.value ? 'text-[13px] font-semibold text-foreground' : 'text-[13px] font-medium text-muted-foreground'}>
                    {a.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <Row icon={PlayCircle} title="Replay the introduction" onPress={() => router.push('/intro')} />
        </Group>

        {/* Testing and dev phase only: where the wallet keeps its data, and who issues the passport certificate. */}
        <Group title="Testing">
          <Row
            icon={Database}
            title="Wallet storage"
            onPress={() => router.push('/wallet-storage')}
            value={
              <Text className="max-w-[45%] text-[13px] text-muted-foreground" numberOfLines={1}>
                {storage === null ? '…' : storageLabel(storage)}
              </Text>
            }
          />
          <Row
            icon={ShieldQuestion}
            title="Certifier"
            onPress={() => router.push('/certifier')}
            value={
              <Text className="max-w-[45%] text-[13px] text-muted-foreground" numberOfLines={1}>
                {certifier === undefined ? '…' : certifierLabel(certifier)}
              </Text>
            }
          />
          <View className="gap-3 px-4 py-3">
            <View className="flex-row items-center gap-3">
              <RowIcon icon={BadgeCheck} />
              <Text className="flex-1 text-[15px] font-medium text-foreground">Certificate issuer</Text>
              {toggle.hint !== null && (
                <Pressable accessibilityRole="button" accessibilityLabel="Why is this locked?" onPress={() => Alert.alert('Certificate issuer', toggle.hint ?? '')} hitSlop={8}>
                  <Text className="text-[13px] font-semibold text-bolt">Why?</Text>
                </Pressable>
              )}
            </View>
            <View className={toggle.enabled ? 'flex-row rounded-full bg-secondary p-1' : 'flex-row rounded-full bg-secondary p-1 opacity-60'}>
              {(
                [
                  { value: 'self', label: 'Self-signed' },
                  { value: 'certifier', label: 'Certifier' },
                ] as const
              ).map((o) => (
                <Pressable
                  key={o.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: shownIssuer === o.value, disabled: !toggle.enabled }}
                  onPress={() => {
                    if (!toggle.enabled) {
                      Alert.alert('Certificate issuer', toggle.hint ?? '');
                      return;
                    }
                    setIssuer(o.value);
                    void saveIssuerMode(o.value);
                  }}
                  className={shownIssuer === o.value ? 'flex-1 items-center rounded-full bg-card py-1.5' : 'flex-1 items-center rounded-full py-1.5'}
                >
                  <Text className={shownIssuer === o.value ? 'text-[13px] font-semibold text-foreground' : 'text-[13px] font-medium text-muted-foreground'}>
                    {o.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </Group>

        <Group footer={settingsFooter(remote ? 'remote' : 'local')}>
          <Row icon={Trash2} title="Delete everything" destructive onPress={() => setConfirming(true)} />
        </Group>

      <Modal visible={confirming} transparent animationType="fade" onRequestClose={() => setConfirming(false)}>
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full gap-4 rounded-3xl bg-background p-6">
            <View className="gap-2">
              <Text className="font-heading text-xl font-semibold text-foreground">{DELETE_COPY.title}</Text>
              <Text className="text-[14px] leading-relaxed text-muted-foreground">{DELETE_COPY.body}</Text>
              {deleteError !== null && <Text className="text-[13px] text-destructive">{deleteError}</Text>}
            </View>
            <View className="gap-2">
              <Pressable accessibilityRole="button" onPress={deleteEverything} className="h-11 items-center justify-center rounded-full bg-destructive active:opacity-90">
                <Text className="text-[15px] font-semibold text-white">{DELETE_COPY.confirm}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setConfirming(false)} className="h-11 items-center justify-center rounded-full bg-secondary">
                <Text className="text-[15px] font-semibold text-foreground">{DELETE_COPY.keep}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </Page>
  );
}

function Group({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  return (
    <View className="gap-1.5">
      {title !== undefined && <Text className="px-4 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</Text>}
      {/* No overflow-hidden: on Android it hides the children of a rounded view (see IdentityCard). */}
      <View className="rounded-2xl border border-border bg-card">
        {/* The prototype's divide-y: a hairline between rows. */}
        {Children.toArray(children).map((child, i) => (
          <Fragment key={i}>
            {i > 0 && <View className="ml-4 h-px bg-border" />}
            {child}
          </Fragment>
        ))}
      </View>
      {footer !== undefined && <Text className="px-4 text-[12px] leading-relaxed text-muted-foreground">{footer}</Text>}
    </View>
  );
}

function RowIcon({ icon: Icon, destructive }: { icon: typeof ShieldCheck; destructive?: boolean }) {
  return (
    <View className={destructive ? 'size-8 items-center justify-center rounded-lg bg-destructive/10' : 'size-8 items-center justify-center rounded-lg bg-secondary'}>
      <Icon className={destructive ? 'text-destructive' : 'text-muted-foreground'} size={16} />
    </View>
  );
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
    <Pressable accessibilityRole="button" onPress={onPress} className="flex-row items-center gap-3 px-4 py-3 active:bg-secondary/50">
      <RowIcon icon={icon} destructive={destructive} />
      <Text className={destructive ? 'min-w-0 flex-1 text-[15px] font-medium text-destructive' : 'min-w-0 flex-1 text-[15px] font-medium text-foreground'} numberOfLines={1}>
        {title}
      </Text>
      {value}
      {onPress !== undefined && !destructive && <ChevronRight className="text-muted-foreground/70" size={16} />}
    </Pressable>
  );
}
