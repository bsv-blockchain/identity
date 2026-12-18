import { router } from 'expo-router';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BadgeCheck, ChevronRight, IdCard, ScanLine, X } from '@/components/icons';
import { setFlow } from '@/flow/useFlowStore';
import { loadPhotoChoice } from '@/identity/photoChoice';
import { TEST_PASSPORTS, testPassportFlow } from './testPassport';

/**
 * Dev only: what "Scan a document" opens. The real camera scan comes first, as in release
 * builds; picking a synthetic Utopia passport instead skips the scan and the chip read and
 * joins the real flow at the chip step, which sends it on to the DID and the certificate.
 */
export function TestPassportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" className="flex-1 bg-black/40" onPress={onClose} />
      <SafeAreaView edges={['bottom']} className="rounded-t-3xl bg-background">
        <View className="gap-4 px-5 pb-4 pt-5">
          <View className="flex-row items-start justify-between gap-3">
            <View className="flex-1">
              <Text textBreakStrategy="balanced" className="font-heading text-title font-semibold text-foreground">Scan a document</Text>
              <Text textBreakStrategy="balanced" className="mt-1 text-footnote text-muted-foreground">
                Dev build: scan a real passport, or pick a test passport to skip the camera and the chip read. Test passports are synthetic, trusted only by a
                certifier running with the test CSCA.
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} className="size-9 items-center justify-center rounded-full bg-secondary">
              <X className="text-foreground" size={16} />
            </Pressable>
          </View>
          <View className="gap-1.5">
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                router.push('/flow/scan');
              }}
              className="flex-row items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 active:bg-secondary"
            >
              <View className="size-8 items-center justify-center rounded-lg bg-secondary">
                <ScanLine className="text-foreground" size={16} />
              </View>
              <View className="min-w-0 flex-1">
                <Text textBreakStrategy="balanced" className="text-callout font-medium text-foreground">Scan a real passport</Text>
                <Text className="text-caption text-muted-foreground">Camera, then the chip</Text>
              </View>
              <ChevronRight className="text-muted-foreground" size={16} />
            </Pressable>
            <Text className="mt-2 px-1 text-caption font-semibold uppercase tracking-wide text-muted-foreground">Test passports</Text>
            {TEST_PASSPORTS.map((p) => (
              <Pressable
                key={p.documentNo}
                accessibilityRole="button"
                onPress={async () => {
                  onClose();
                  // Like a chip read: the photo comes along only if the holder chose to keep it.
                  const flow = testPassportFlow(p);
                  if ((await loadPhotoChoice()) !== 'keep') delete flow.read.originalFacePhoto;
                  setFlow({ ...flow, sponsored: null, did: null });
                  router.push('/flow/chip');
                }}
                className="flex-row items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 active:bg-secondary"
              >
                <View className="size-8 items-center justify-center rounded-lg bg-secondary">
                  <IdCard className="text-foreground" size={16} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-callout font-medium text-foreground" numberOfLines={1}>
                    {p.label}
                  </Text>
                  <Text className="text-caption text-muted-foreground" numberOfLines={1}>
                    {p.documentNo}
                  </Text>
                </View>
                <ChevronRight className="text-muted-foreground" size={16} />
              </Pressable>
            ))}
            <Text className="mt-2 px-1 text-caption font-semibold uppercase tracking-wide text-muted-foreground">Screen previews</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                // The first test passport and a placeholder DID; the screen skips the certifier and the wallet.
                setFlow({ ...testPassportFlow(TEST_PASSPORTS[0]!), sponsored: true, did: PREVIEW_DID });
                router.push({ pathname: '/flow/certificate', params: { preview: '1' } });
              }}
              className="flex-row items-center gap-3 rounded-2xl border border-dashed border-border px-4 py-3 active:bg-secondary"
            >
              <View className="size-8 items-center justify-center rounded-lg bg-secondary">
                <BadgeCheck className="text-foreground" size={16} />
              </View>
              <View className="min-w-0 flex-1">
                <Text textBreakStrategy="balanced" className="text-callout font-medium text-foreground">Certifier certificate issued</Text>
                <Text className="text-caption text-muted-foreground">The last flow step, without a certifier. Nothing is saved.</Text>
              </View>
              <ChevronRight className="text-muted-foreground" size={16} />
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

/** Placeholder DID state for the screen preview: not on any chain. */
const PREVIEW_DID = { did: 'did:bsv:preview-not-a-real-did', issuanceTxid: '0'.repeat(64), documentTxid: '0'.repeat(64) };
