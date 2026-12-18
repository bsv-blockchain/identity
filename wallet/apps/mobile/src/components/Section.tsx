import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import type { ShieldCheck } from './icons';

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
