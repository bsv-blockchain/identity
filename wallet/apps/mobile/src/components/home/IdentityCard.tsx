import { Image, StyleSheet, Text, View, useColorScheme } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { CHIP_LEVEL, SELF_SIGNED, UNPROVED, expiryLabel, expiryState, type IdentityCardData } from '@/identity/card';
import { ShieldQuestion } from '../icons';

const SAMPLE_PHOTO = require('../../../assets/images/welcome/document-photo.jpg');

const SAMPLE_CARD: IdentityCardData = { name: 'Vzorka Specimen', initials: 'VS', document: 'Passport', goodUntil: '18 Sep 2034', expires: '2034-09-18', selfSigned: false };

/**
 * Home before any certificate: the card as it looks once a passport is checked, filled with the
 * specimen passport from the introduction and marked Sample, so the first screen shows what the
 * app is for instead of an empty box. The line under it says plainly that nothing is proved yet.
 */
export function SampleIdentityCard() {
  return (
    <View className="gap-2">
      <View accessibilityLabel="Sample identity card" style={{ opacity: 0.92 }}>
        <IdentityCard card={SAMPLE_CARD} sample />
      </View>
      <Text textBreakStrategy="balanced" className="px-1 text-footnote text-muted-foreground">
        {UNPROVED.title}. This is a sample: scan your passport to get your own card.
      </Text>
    </View>
  );
}

/**
 * The home screen's hero card, ported from prototype/components/identity/identity-card.tsx.
 * Before a certificate it says nothing is proved; after, it is the one gradient surface in the
 * app, at the single level 0.1 reaches. The passport photo kept on this phone (identity/portrait.ts)
 * shows when there is one; initials stand in for it otherwise.
 */
export function IdentityCard({
  card,
  photo = null,
  sample = false,
}: {
  card: IdentityCardData | null;
  photo?: string | null;
  /** A specimen card before any certificate, labelled Sample (see SampleIdentityCard). */
  sample?: boolean;
}) {
  if (card === null) {
    return (
      <View className="gap-4 rounded-3xl border border-border bg-card p-5">
        <View className="size-11 items-center justify-center rounded-2xl bg-secondary">
          <ShieldQuestion className="text-muted-foreground" size={20} />
        </View>
        <View>
          <Text textBreakStrategy="balanced" className="font-heading text-title font-semibold text-foreground">{UNPROVED.title}</Text>
          <Text textBreakStrategy="balanced" className="mt-1 text-footnote text-muted-foreground">{UNPROVED.body}</Text>
        </View>
        <LevelMeter level={0} />
      </View>
    );
  }

  if (card.selfSigned) return <SelfSignedCard card={card} photo={photo} />;

  return (
    <View className="rounded-3xl bg-bolt p-5">
      {/* No overflow-hidden here: on Android it hid every child of this card. The gradient rounds itself. */}
      <CardGradient />
      <View className="flex-row items-start gap-4">
        {sample ? (
          <Image source={SAMPLE_PHOTO} className="aspect-[3/4] w-20 rounded-2xl border border-white/25" resizeMode="cover" />
        ) : photo !== null ? (
          <Portrait photo={photo} className="aspect-[3/4] w-20 rounded-2xl border border-white/25" />
        ) : (
          <View className="aspect-[3/4] w-20 items-center justify-center rounded-2xl border border-white/25 bg-white/15">
            <Text textBreakStrategy="balanced" className="font-heading text-display font-semibold text-white">{card.initials}</Text>
          </View>
        )}
        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-2">
            <View className="rounded-full bg-white/20 px-2 py-0.5">
              <Text maxFontSizeMultiplier={1.3} className="text-caption font-semibold text-white">Level {CHIP_LEVEL.level}</Text>
            </View>
            <Text className="flex-shrink text-caption font-medium uppercase tracking-widest text-white/70" numberOfLines={1}>
              {CHIP_LEVEL.name}
            </Text>
          </View>
          {sample && (
            <View className="mt-2 flex-row">
              <View className="rounded-full bg-white px-2 py-0.5">
                <Text maxFontSizeMultiplier={1.3} className="text-caption font-bold uppercase tracking-widest text-bolt">
                  Sample
                </Text>
              </View>
            </View>
          )}
          <Text className="mt-2 font-heading text-title font-semibold text-white" numberOfLines={2}>
            {card.name}
          </Text>
        </View>
      </View>
      <Text textBreakStrategy="balanced" className="mt-4 text-footnote text-white/85">{CHIP_LEVEL.meaning}</Text>
      <View className="mt-4 flex-row items-center justify-between gap-3 border-t border-white/20 pt-3">
        <Text maxFontSizeMultiplier={1.3} className="text-caption text-white/70">{card.document}</Text>
        <Expiry card={card} onGradient />
      </View>
    </View>
  );
}

/**
 * A certificate the wallet signed itself (Settings > Testing). Deliberately not the gradient hero:
 * that surface means a check by someone else, and nobody else checked this one.
 */
function SelfSignedCard({ card, photo }: { card: IdentityCardData; photo: string | null }) {
  return (
    <View className="rounded-3xl border border-dashed border-border bg-card p-5">
      <View className="flex-row items-start gap-4">
        {photo !== null ? (
          <Portrait photo={photo} className="aspect-[3/4] w-20 rounded-2xl" />
        ) : (
          <View className="aspect-[3/4] w-20 items-center justify-center rounded-2xl bg-secondary">
            <Text textBreakStrategy="balanced" className="font-heading text-display font-semibold text-foreground">{card.initials}</Text>
          </View>
        )}
        <View className="min-w-0 flex-1">
          <View className="flex-row">
            <View className="rounded-full bg-secondary px-2 py-0.5">
              <Text maxFontSizeMultiplier={1.3} className="text-caption font-semibold uppercase tracking-widest text-muted-foreground">{SELF_SIGNED.name}</Text>
            </View>
          </View>
          <Text className="mt-2 font-heading text-title font-semibold text-foreground" numberOfLines={2}>
            {card.name}
          </Text>
        </View>
      </View>
      <Text textBreakStrategy="balanced" className="mt-4 text-footnote text-muted-foreground">{SELF_SIGNED.meaning}</Text>
      <View className="mt-4 flex-row items-center justify-between gap-3 border-t border-border pt-3">
        <Text maxFontSizeMultiplier={1.3} className="text-caption text-muted-foreground">{card.document}</Text>
        <Expiry card={card} />
      </View>
    </View>
  );
}

/** The passport photo (base64 JPEG). An Image rounds itself, so no overflow-hidden is needed. */
export function Portrait({ photo, className }: { photo: string; className: string }) {
  return (
    <Image
      source={{ uri: `data:image/jpeg;base64,${photo}` }}
      className={className}
      resizeMode="cover"
      accessibilityLabel="Your passport photo"
    />
  );
}

/** bolt into brand-deep, with the prototype's cyan glow at the top right. SVG stops take colours, not classes; rx matches rounded-3xl. */
function CardGradient() {
  const bolt = useColorScheme() === 'dark' ? 'rgb(14,133,255)' : 'rgb(6,68,255)';
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id="card" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={bolt} />
          <Stop offset="0.5" stopColor={bolt} />
          <Stop offset="1" stopColor="rgb(19,26,148)" />
        </LinearGradient>
        <RadialGradient id="glow" cx="0.88" cy="0.08" rx="1.2" ry="0.9" fx="0.88" fy="0.08">
          <Stop offset="0" stopColor="rgb(0,230,255)" stopOpacity={0.45 * 0.7} />
          <Stop offset="0.55" stopColor="rgb(0,230,255)" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" rx={24} fill="url(#card)" />
      <Rect width="100%" height="100%" rx={24} fill="url(#glow)" />
    </Svg>
    </View>
  );
}

/** Four segments, not a bar: a level is a rung, never a percentage. 0.1 fills three at most. */
export function LevelMeter({ level, showLabel = true }: { level: 0 | 3; showLabel?: boolean }) {
  return (
    <View className="gap-1.5" accessibilityLabel={level === 0 ? 'No assurance level yet' : `Assurance level ${level} of 4, ${CHIP_LEVEL.name}`}>
      <View className="flex-row items-center gap-1">
        {[1, 2, 3, 4].map((l) => (
          <View key={l} className={l > level ? 'h-1.5 flex-1 rounded-full bg-border' : 'h-1.5 flex-1 rounded-full bg-bolt'} />
        ))}
      </View>
      {showLabel && (
        <Text className="text-caption text-muted-foreground">{level === 0 ? UNPROVED.title : `Level ${level} of 4, ${CHIP_LEVEL.name.toLowerCase()}`}</Text>
      )}
    </View>
  );
}

/**
 * The card's expiry: a quiet "Good until" while the passport is valid, a pill once it expires
 * within 90 days or has expired, so the holder sees it in time to renew (identity/card.ts).
 */
function Expiry({ card, onGradient = false }: { card: IdentityCardData; onGradient?: boolean }) {
  const state = expiryState(card.expires, new Date());
  if (state === null) return null;
  const label = expiryLabel(state, card.goodUntil);
  if (state.kind === 'valid') {
    return (
      <Text maxFontSizeMultiplier={1.3} className={onGradient ? 'text-caption text-white/70' : 'text-caption text-muted-foreground'}>
        {label}
      </Text>
    );
  }
  return (
    <View className={state.kind === 'expired' ? 'rounded-full bg-destructive px-2 py-0.5' : 'rounded-full bg-warning px-2 py-0.5'}>
      <Text maxFontSizeMultiplier={1.3} className={state.kind === 'expired' ? 'text-caption font-semibold text-white' : 'text-caption font-semibold text-black'}>
        {label}
      </Text>
    </View>
  );
}
