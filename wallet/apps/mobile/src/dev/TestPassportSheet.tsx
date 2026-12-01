import { router } from 'expo-router';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, IdCard, X } from '@/components/icons';
import { setFlow } from '@/flow/useFlowStore';
import { TEST_PASSPORTS, testPassportFlow } from './testPassport';

/**
 * Dev only: what "Scan a document" opens instead of the camera. Picking a synthetic Utopia
 * passport skips the scan and the chip read and joins the real flow at the chip step, which
 * sends it to the certifier, then on to the DID and the certificate.
 */
export function TestPassportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" className="flex-1 bg-black/40" onPress={onClose} />
      <SafeAreaView edges={['bottom']} className="rounded-t-3xl bg-background">
        <View className="gap-4 px-5 pb-4 pt-5">
          <View className="flex-row items-start justify-between gap-3">
            <View className="flex-1">
              <Text className="font-heading text-xl font-semibold text-foreground">Pick a test passport</Text>
              <Text className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                Dev build: skips the camera and the chip read. Synthetic passports, trusted only by a certifier running with the test CSCA.
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} className="size-9 items-center justify-center rounded-full bg-secondary">
              <X className="text-foreground" size={16} />
            </Pressable>
          </View>
          <View className="gap-1.5">
            {TEST_PASSPORTS.map((p) => (
              <Pressable
                key={p.documentNo}
                accessibilityRole="button"
                onPress={() => {
                  onClose();
                  setFlow({ ...testPassportFlow(p), sponsored: null, did: null });
                  router.push('/flow/chip');
                }}
                className="flex-row items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 active:bg-secondary"
              >
                <View className="size-8 items-center justify-center rounded-lg bg-secondary">
                  <IdCard className="text-foreground" size={16} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-medium text-foreground" numberOfLines={1}>
                    {p.label}
                  </Text>
                  <Text className="text-[12px] text-muted-foreground" numberOfLines={1}>
                    {p.documentNo}
                  </Text>
                </View>
                <ChevronRight className="text-muted-foreground" size={16} />
              </Pressable>
            ))}
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}
