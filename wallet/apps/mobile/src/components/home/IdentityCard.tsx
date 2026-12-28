import { Image, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { CHIP_LEVEL, SELF_SIGNED, UNCHECKED_ISSUER, UNPROVED, expiryLabel, expiryState, type IdentityCardData } from '@/identity/card';
import { haptic } from '@/platform/haptics';
import { ChipSymbol } from '../flow/ChipSymbol';
import { BadgeCheck, Info, ShieldQuestion } from '../icons';
import { toast } from '../Toast';

const SAMPLE_PHOTO = require('../../../assets/images/welcome/document-photo.jpg');

const SAMPLE_CARD: IdentityCardData = { name: 'Vzorka Specimen', initials: 'VS', document: 'Passport', goodUntil: '18 Sep 2034', expires: '2034-09-18', selfSigned: false };

/**
 * Home before any certificate: the card as it looks once a passport is checked, filled with the
 * specimen passport from the introduction and marked Sample, so the first screen shows what the
 * app is for instead of an empty box. The line under it says plainly that nothing is proved yet.
 */
export function SampleIdentityCard() {
  return (
    <View className="gap-2.5">
      <View style={{ opacity: 0.94 }}>
        <IdentityCard card={SAMPLE_CARD} sample />
      </View>
      <Text textBreakStrategy="balanced" className="px-1 text-footnote text-muted-foreground">
        {UNPROVED.title}. This is a sample: scan your passport to get your own card.
      </Text>
    </View>
  );
}

/** What a card's level means, as a toast when the card is tapped: the card itself stays short. */
function explainLevel() {
  void haptic.tap();
  toast(`Level ${CHIP_LEVEL.level}, ${CHIP_LEVEL.name.toLowerCase()}`, 'info', CHIP_LEVEL.meaning);
}

/**
 * The home screen's identity card, laid out like the document cards of the national wallets
 * (Singpass, NL Wallet): the document and its level along the top, the holder's photo and name in
 * the middle, the expiry and the chip mark along the foot. What the level means is one tap away,
 * as a toast, rather than a paragraph on the card. The checked card is the one gradient surface
 * in the app; a self-signed one stays plain (SelfSignedCard). The passport photo kept on this
 * phone (identity/portrait.ts) shows when there is one; initials stand in for it otherwise.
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

  if (card.selfSigned || card.issuerUnchecked) return <UnratedCard card={card} photo={photo} />;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${sample ? 'Sample card. ' : ''}${card.name}, ${card.document}, level ${CHIP_LEVEL.level}, ${CHIP_LEVEL.name}`}
      accessibilityHint="Shows what this level means"
      onPress={explainLevel}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.985 : 1 }] })}
    >
      <View className="gap-5 rounded-3xl bg-bolt p-5" style={{ boxShadow: '0px 18px 36px -18px rgba(6, 30, 140, 0.55)' }}>
        {/* No overflow-hidden here: on Android it hid every child of this card. The art rounds itself. */}
        <CardGradient />
        <Guilloche />

        {/* the document, and how far it is checked */}
        <View className="flex-row items-center gap-2">
          <Text maxFontSizeMultiplier={1.3} className="min-w-0 flex-1 text-caption font-semibold uppercase tracking-widest text-white/75" numberOfLines={1}>
            {card.document}
          </Text>
          {sample && (
            <View className="rounded-full bg-white px-2 py-0.5">
              <Text maxFontSizeMultiplier={1.3} className="text-caption font-bold uppercase tracking-widest text-bolt">
                Sample
              </Text>
            </View>
          )}
          <View className="flex-row items-center gap-1 rounded-full bg-white/20 py-0.5 pl-2 pr-1.5">
            <Text maxFontSizeMultiplier={1.3} className="text-caption font-semibold text-white">
              Level {CHIP_LEVEL.level}
            </Text>
            <Info color="rgba(255,255,255,0.85)" size={13} />
          </View>
        </View>

        {/* who */}
        <View className="flex-row items-center gap-4">
          {sample ? (
            <Image source={SAMPLE_PHOTO} className="aspect-[3/4] w-[68px] rounded-xl border border-white/30" resizeMode="cover" />
          ) : photo !== null ? (
            <Portrait photo={photo} className="aspect-[3/4] w-[68px] rounded-xl border border-white/30" />
          ) : (
            <View className="aspect-[3/4] w-[68px] items-center justify-center rounded-xl border border-white/30 bg-white/15">
              <Text className="font-heading text-title font-semibold text-white">{card.initials}</Text>
            </View>
          )}
          <View className="min-w-0 flex-1 gap-1.5">
            <Text className="font-heading text-title font-semibold text-white" numberOfLines={2}>
              {card.name}
            </Text>
            <View className="flex-row items-center gap-1.5">
              <BadgeCheck color="rgba(255,255,255,0.9)" size={15} />
              <Text maxFontSizeMultiplier={1.3} className="text-footnote font-medium text-white/90">
                {CHIP_LEVEL.name}
              </Text>
            </View>
          </View>
        </View>

        {/* until when, and the chip mark every e-passport carries */}
        <View className="flex-row items-center justify-between gap-3">
          <Expiry card={card} onGradient />
          <ChipSymbol size={26} color="rgba(255,226,160,0.9)" />
        </View>
      </View>
    </Pressable>
  );
}

function UnratedCard({ card, photo }: { card: IdentityCardData; photo: string | null }) {
  const label = card.warning ? { name: card.warning, meaning: 'Check the latest status with the issuer before using this card.' } : card.issuerUnchecked ? UNCHECKED_ISSUER : SELF_SIGNED;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${card.name}, ${card.document}, ${label.name}`}
      accessibilityHint="Explains why there is no assurance level"
      onPress={() => {
        void haptic.tap();
        toast(label.name, 'info', label.meaning);
      }}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.985 : 1 }] })}
    >
      <View className="gap-5 rounded-3xl border border-dashed border-muted-foreground/40 bg-card p-5">
        <View className="flex-row items-center gap-2">
          <Text maxFontSizeMultiplier={1.3} className="min-w-0 flex-1 text-caption font-semibold uppercase tracking-widest text-muted-foreground" numberOfLines={1}>
            {card.document}
          </Text>
          <View className="flex-row items-center gap-1 rounded-full bg-secondary py-0.5 pl-2 pr-1.5">
            <Text maxFontSizeMultiplier={1.3} className="text-caption font-semibold text-muted-foreground">
              {label.name}
            </Text>
            <Info className="text-muted-foreground" size={13} />
          </View>
        </View>
        <View className="flex-row items-center gap-4">
          {photo !== null ? (
            <Portrait photo={photo} className="aspect-[3/4] w-[68px] rounded-xl" />
          ) : (
            <View className="aspect-[3/4] w-[68px] items-center justify-center rounded-xl bg-secondary">
              <Text className="font-heading text-title font-semibold text-foreground">{card.initials}</Text>
            </View>
          )}
          <Text className="min-w-0 flex-1 font-heading text-title font-semibold text-foreground" numberOfLines={2}>
            {card.name}
          </Text>
        </View>
        <View className="flex-row items-center justify-between gap-3">
          <Expiry card={card} />
          <ChipSymbol size={26} color="rgb(140,140,146)" />
        </View>
      </View>
    </Pressable>
  );
}

/**
 * Fine wavy line work across the card, like the security print on a passport page. Decoration
 * only. Clipped to the card's rounded corners inside the SVG (overflow-hidden is not an option on
 * Android, see above).
 */
function Guilloche() {
  const lines = Array.from({ length: 18 }, (_, i) => {
    const y = 12 + i * 15;
    let d = `M -10 ${y}`;
    for (let x = -10; x <= 640; x += 12) d += ` L ${x} ${(y + Math.sin((x + i * 22) / 38) * 7).toFixed(1)}`;
    return d;
  });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <ClipPath id="cardClip">
            <Rect width="100%" height="100%" rx={24} />
          </ClipPath>
        </Defs>
        <G clipPath="url(#cardClip)">
          {lines.map((d, i) => (
            <Path key={i} d={d} fill="none" stroke="white" strokeOpacity={0.07} strokeWidth={1} />
          ))}
        </G>
      </Svg>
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
