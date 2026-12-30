import { Pressable, Text, View } from 'react-native';
import { Check, ChevronRight } from '../icons';

/**
 * "Finish setting up" on home: the two things a new wallet still needs, each a tap away, ticked
 * as they are done and gone once both are. The phrase comes first because scanning waits for it.
 */
export function SetupChecklist({
  backedUp,
  scanned,
  onBackUp,
  onScan,
}: {
  backedUp: boolean;
  scanned: boolean;
  onBackUp: () => void;
  onScan: () => void;
}) {
  if (backedUp && scanned) return null;
  const steps = [
    { title: 'Save your recovery phrase', body: 'Your way back in if you lose this phone.', done: backedUp, onPress: onBackUp },
    { title: 'Scan your passport', body: 'Get a certificate for your identity.', done: scanned, onPress: onScan },
  ];
  const done = steps.filter((s) => s.done).length;
  return (
    <View className="gap-1 rounded-3xl border border-border bg-card p-2">
      <View className="flex-row items-center justify-between px-3 pb-1 pt-2">
        <Text textBreakStrategy="balanced" accessibilityRole="header" className="mr-2 min-w-0 flex-1 font-heading text-headline text-foreground">
          Finish setting up
        </Text>
        <Text textBreakStrategy="balanced" maxFontSizeMultiplier={1.3} className="text-footnote font-medium text-muted-foreground">
          {done} of {steps.length}
        </Text>
      </View>
      {steps.map((s) => (
        <Pressable
          key={s.title}
          accessibilityRole="button"
          accessibilityState={{ checked: s.done, disabled: s.done }}
          disabled={s.done}
          onPress={s.onPress}
          className="flex-row items-center gap-3 rounded-2xl px-3 py-3 active:bg-secondary"
        >
          <View className={s.done ? 'size-7 items-center justify-center rounded-full bg-positive' : 'size-7 rounded-full border-2 border-muted-foreground/60'}>
            {s.done && <Check className="text-positive-foreground" size={14} strokeWidth={3} />}
          </View>
          <View className="min-w-0 flex-1">
            <Text textBreakStrategy="balanced" className={s.done ? 'text-body font-medium text-muted-foreground line-through' : 'text-body font-semibold text-foreground'}>{s.title}</Text>
            {!s.done && <Text textBreakStrategy="balanced" className="text-footnote text-muted-foreground">{s.body}</Text>}
          </View>
          {!s.done && <ChevronRight className="text-muted-foreground" size={16} />}
        </Pressable>
      ))}
    </View>
  );
}
