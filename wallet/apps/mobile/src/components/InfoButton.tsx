import { useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, Pressable, Text, View } from 'react-native';
import { Info } from './icons';
import { Sheet } from './Sheet';
import { Button, TextButton } from './ui';

export type InfoTopic = { title: string; body: string };

/** Optional context only. Keep the decision and any consequences on the page. */
export function InfoButton({ title, body, showTitle = false, rowIcon: Icon, action }: InfoTopic & {
  showTitle?: boolean;
  rowIcon?: typeof Info;
  action?: { label: string; onPress: () => void };
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<View>(null);
  function close() {
    setOpen(false);
    requestAnimationFrame(() => {
      if (trigger.current) AccessibilityInfo.sendAccessibilityEvent(trigger.current, 'focus');
    });
  }
  return (
    <>
      <Pressable
        ref={trigger}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint="Opens more information"
        accessibilityState={{ expanded: open }}
        onPress={() => { Keyboard.dismiss(); setOpen(true); }}
        className={Icon
          ? 'min-h-[56px] flex-row items-center gap-3 rounded-3xl px-4 py-3 active:bg-secondary/60'
          : showTitle
            ? 'min-h-[44px] flex-row items-center justify-center gap-2 rounded-full px-3 py-2 active:bg-secondary'
            : 'size-11 items-center justify-center rounded-full active:bg-secondary'}
      >
        {Icon && <>
          <Icon className="text-bolt" size={20} strokeWidth={1.85} />
          <Text className="flex-1 text-body font-medium text-foreground">{title}</Text>
        </>}
        <Info size={showTitle || Icon ? 17 : 22} strokeWidth={1.9} className={Icon ? 'text-muted-foreground' : 'text-bolt'} />
        {showTitle && <Text className="shrink text-center text-callout font-semibold text-bolt">{title}</Text>}
      </Pressable>
      {open && (
        <Sheet open title={title} body={body} onClose={close}>
          <Button size="lg" label="Got it" onPress={close} />
          {action && <TextButton tone="quiet" label={action.label} onPress={() => {
            setOpen(false);
            action.onPress();
          }} />}
        </Sheet>
      )}
    </>
  );
}
