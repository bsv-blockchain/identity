import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { haptic } from '@/platform/haptics';
import type { Held } from '@/identity/home';
import { ChevronRight, IdCard } from '../icons';
import { IdentityCard, cardStatus } from './IdentityCard';

export function CardStack({ cards, hidden, open }: { cards: Held[]; hidden: boolean; open: (serial: string) => void }) {
  const [selected, select] = useState<string>();
  const still = useReducedMotion();
  const active = cards.find(c => c.serial === selected) ?? cards.at(-1);
  if (!active) return null;
  return (
    <View>
      {[...cards].reverse().map(({ serial, card, issuer, photo }, i) => (
        <Animated.View key={serial} layout={still ? undefined : LinearTransition.duration(230)}>
          {active.serial === serial ?
            <IdentityCard card={card} issuer={issuer} photo={photo} hidden={hidden} onOpen={() => open(serial)} /> :
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: false }}
              accessibilityHint="Expand this card" onPress={() => { void haptic.select(); select(serial); }}
              className="mt-1 min-h-16 flex-row items-center gap-3 rounded-3xl border border-border bg-card px-5 pt-4 pb-8 -mb-5 active:opacity-70"
              style={i === cards.length - 1 ? { marginBottom: 0, paddingBottom: 16 } : undefined}>
              <IdCard className="text-bolt" size={22} />
              <View className="min-w-0 flex-1">
                <Text className="text-body font-semibold text-foreground">{hidden ? 'Passport' : card.document} · {cards.length - i}</Text>
                <Text className="text-footnote text-muted-foreground">{cardStatus(card).name}</Text>
              </View>
              <ChevronRight className="text-muted-foreground" size={18} />
            </Pressable>}
        </Animated.View>
      ))}
    </View>
  );
}
