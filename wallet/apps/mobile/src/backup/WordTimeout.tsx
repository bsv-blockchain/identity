import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { TextButton } from '@/components/ui';
import { dropWords } from './session';

/** Mount only while sensitive content is visible. An explicit extension
 * gives another full interval, including for screen reader users. */
export function WordTimeout({ hide, deadline, onExtend }: { hide: () => void; deadline?: number; onExtend?: () => void }) {
  const [interval, extend] = useState(0);
  const [warnedAt, setWarnedAt] = useState<number>();
  const warning = warnedAt === (deadline ?? interval);
  const reset = useRef(hide);
  useEffect(() => { reset.current = hide; }, [hide]);
  useEffect(() => {
    const remaining = deadline === undefined ? 120_000 : deadline - Date.now();
    const warn = setTimeout(() => setWarnedAt(deadline ?? interval), Math.max(0, remaining - 30_000));
    const expire = setTimeout(() => {
      dropWords();
      reset.current();
    }, Math.max(0, remaining));
    return () => {
      clearTimeout(warn);
      clearTimeout(expire);
    };
  }, [interval, deadline]);
  return (
    <View className="items-center">
      <Text accessibilityLiveRegion="polite" accessibilityRole={warning ? 'alert' : 'text'}
        className="text-center text-footnote text-muted-foreground">
        {warning ? 'Less than 30 seconds left. Extend to keep your place.' : 'For privacy, this clears after two minutes.'}
      </Text>
      <TextButton tone={warning ? 'link' : 'quiet'} label="Add two minutes" onPress={() => {
        if (deadline !== undefined && Date.now() >= deadline) return;
        onExtend?.();
        extend(n => n + 1);
      }} />
    </View>
  );
}
