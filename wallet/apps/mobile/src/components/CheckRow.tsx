import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { CheckStatus, DocCheck } from '@/certificate/detail';
import { Check, ChevronRight, Minus, X } from './icons';

const SPOKEN: Record<CheckStatus, string> = { pass: 'Passed', fail: 'Failed', notChecked: 'Not checked' };

/** Three states, never two: a check that did not run is a muted dash, read as "Not checked", never a pass. */
export function StatusGlyph({ status, size = 18 }: { status: CheckStatus; size?: number }) {
  if (status === 'pass') return <Check className="text-positive" size={size} strokeWidth={2.8} />;
  if (status === 'fail') return <X className="text-destructive" size={size} strokeWidth={2.8} />;
  return <Minus className="text-muted-foreground/60" size={size} strokeWidth={2.8} />;
}

/**
 * One check, after the prototype's components/result/check-row.tsx: tap to open the line on what
 * it is and what its result means here. Sits in a card of rows; the last row has no divider.
 */
export function CheckRow({ check, last }: { check: DocCheck; last?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <View className={last === true ? '' : 'border-b border-border'}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${check.label}: ${SPOKEN[check.status]}`}
        accessibilityHint={open ? 'Hides what this check means' : 'Shows what this check means'}
        onPress={() => setOpen((v) => !v)}
        className="flex-row items-center gap-2 py-3 active:opacity-70"
      >
        <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
          <ChevronRight className="text-muted-foreground" size={14} />
        </View>
        <Text className={`min-w-0 flex-1 text-[15px] ${check.status === 'notChecked' ? 'text-muted-foreground' : 'text-foreground'}`}>
          {check.label}
        </Text>
        <StatusGlyph status={check.status} />
      </Pressable>
      {open && <Text className="pb-3 pl-[22px] pr-7 text-[13px] leading-relaxed text-muted-foreground">{check.detail}</Text>}
    </View>
  );
}
