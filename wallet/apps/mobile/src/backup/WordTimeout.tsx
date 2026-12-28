import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { TextButton } from '@/components/ui';
import { dropWords } from './session';

/** Mount only while sensitive content is visible. An explicit extension
 * gives another full interval, including for screen reader users. */
export function WordTimeout({ hide }: { hide: () => void }) {
  const [interval, extend] = useState(0);
  const [warning, setWarning] = useState(false);
  const reset = useRef(hide);
  useEffect(() => { reset.current = hide; }, [hide]);
  useEffect(() => {
    const warn = setTimeout(() => setWarning(true), 90_000);
    const expire = setTimeout(() => {
      dropWords();
      reset.current();
    }, 120_000);
    return () => {
      clearTimeout(warn);
      clearTimeout(expire);
    };
  }, [interval]);
  return (
    <View className="items-center">
      <Text accessibilityLiveRegion="polite" accessibilityRole={warning ? 'alert' : 'text'}
        className="text-center text-footnote text-muted-foreground">
        {warning ? 'Less than 30 seconds left. Extend to keep your place.' : 'For privacy, this clears after two minutes.'}
      </Text>
      <TextButton label="Give me two more minutes" onPress={() => {
        setWarning(false);
        extend(n => n + 1);
      }} />
    </View>
  );
}
