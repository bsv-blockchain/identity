import { useState, type ReactNode } from 'react';
import { I18nManager, Pressable, Text, View } from 'react-native';
import { ChevronRight, type ShieldCheck } from './icons';

/** A titled section of a screen: a muted icon and a heading, then its cards. After the prototype's result screen. */
export function Section({ icon: Icon, title, children }: { icon: typeof ShieldCheck; title: string; children: ReactNode }) {
  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-2">
        <Icon className="text-muted-foreground" size={16} />
        <Text textBreakStrategy="balanced" className="font-heading text-headline font-semibold text-foreground">{title}</Text>
      </View>
      {children}
    </View>
  );
}

/** Keep the outcome visible. Put supporting fields behind a labelled disclosure. */
export function Details({ title, icon: Icon, children }: { title: string; icon: typeof ShieldCheck; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View className="gap-2">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => setOpen(value => !value)}
        className="min-h-[56px] flex-row items-center gap-3 rounded-2xl bg-card px-4 py-3 active:bg-secondary">
        <Icon size={20} className="text-bolt" />
        <Text className="flex-1 text-body font-medium text-foreground">{title}</Text>
        <ChevronRight className="text-muted-foreground" size={18} style={{ transform: [{ rotate: open ? '90deg' : I18nManager.isRTL ? '180deg' : '0deg' }] }} />
      </Pressable>
      {open && children}
    </View>
  );
}
