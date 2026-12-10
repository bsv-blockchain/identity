import { Text, View } from 'react-native';
import type { CheckStatus } from '@/certificate/detail';
import { StatusGlyph } from './CheckRow';

const TINT: Record<CheckStatus, string> = { pass: 'bg-positive/15', fail: 'bg-destructive/15', notChecked: 'bg-secondary' };

/** One outcome as a card: a status glyph, a short title and the sentence that explains it. */
export function StatusCard({ status, title, text }: { status: CheckStatus; title: string; text: string }) {
  return (
    <View className="flex-row items-start gap-3 rounded-2xl border border-border bg-card p-4">
      <View className={`size-9 items-center justify-center rounded-full ${TINT[status]}`}>
        <StatusGlyph status={status} size={16} />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-[15px] font-medium text-foreground">{title}</Text>
        <Text className={`text-[13px] leading-relaxed ${status === 'fail' ? 'text-destructive' : 'text-muted-foreground'}`}>{text}</Text>
      </View>
    </View>
  );
}
