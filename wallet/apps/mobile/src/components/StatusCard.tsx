import { Text, View } from 'react-native';
import type { CheckStatus } from '@/certificate/detail';
import { StatusGlyph } from './CheckRow';
import { TriangleAlert } from './icons';
import { Card, Spinner } from './ui';

/** A check's outcome, plus `working` (a spinner while a step runs) and `warning` (something to heed, not a failure). */
export type CardStatus = CheckStatus | 'working' | 'warning';

const TINT: Record<CardStatus, string> = {
  pass: 'bg-positive/15',
  fail: 'bg-destructive/15',
  notChecked: 'bg-secondary',
  working: 'bg-secondary',
  warning: 'bg-warning/15',
};

/** A status in a tinted circle: the status card's badge, and the chip protocol strip on the document screen. */
export function StatusBadge({ status }: { status: CardStatus }) {
  return (
    <View className={`size-9 items-center justify-center rounded-full ${TINT[status]}`}>
      {status === 'working' ? (
        <Spinner />
      ) : status === 'warning' ? (
        <TriangleAlert className="text-warning" size={16} strokeWidth={2.4} />
      ) : (
        <StatusGlyph status={status} size={16} />
      )}
    </View>
  );
}

/** One outcome as a card: a status badge, a short title, the sentence that explains it and, if any, a technical detail. */
export function StatusCard({ status, title, text, detail }: { status: CardStatus; title: string; text?: string; detail?: string }) {
  return (
    <Card row>
      <StatusBadge status={status} />
      <View className="min-w-0 flex-1 gap-0.5 self-center">
        <Text textBreakStrategy="balanced" className="text-body font-medium text-foreground">{title}</Text>
        {text !== undefined && (
          <Text textBreakStrategy="balanced" className={`text-footnote ${status === 'fail' ? 'text-destructive' : 'text-muted-foreground'}`}>{text}</Text>
        )}
        {detail !== undefined && <Text selectable className="mt-1 text-caption text-muted-foreground">{detail}</Text>}
      </View>
    </Card>
  );
}
