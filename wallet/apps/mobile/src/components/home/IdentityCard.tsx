import { Image, Pressable, StyleSheet, Text, View, useColorScheme, useWindowDimensions } from 'react-native';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { CHIP_LEVEL, SELF_SIGNED, UNCHECKED_ISSUER, UNPROVED, expiryLabel, expiryState, type IdentityCardData } from '@/identity/card';
import { haptic } from '@/platform/haptics';
import { ChipSymbol } from '../flow/ChipSymbol';
import { BadgeCheck, Info, ShieldQuestion } from '../icons';
import { toast } from '../Toast';

const SAMPLE_PHOTO = require('../../../assets/images/welcome/document-photo.jpg');

const SAMPLE_CARD = { name: 'Clara Bennett', document: 'Passport', goodUntil: '18 Sep 2034' };

/** The specimen has its own white finish so it stays distinct from a checked passport. */
export function SampleIdentityCard() {
  const { width, fontScale } = useWindowDimensions();
  // Reserve space for the page and card insets, portrait and gap before fitting the surname.
  const stacked = width - 160 < 116 * fontScale;
  return (
    <View className="gap-2.5">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Sample passport. ${SAMPLE_CARD.name}, level ${CHIP_LEVEL.level}, ${CHIP_LEVEL.name}`}
        accessibilityHint="Shows what this level means"
        onPress={explainLevel}
        style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.985 : 1 }] })}
      >
        <View
          className="gap-5 rounded-3xl bg-white p-5"
          style={{ boxShadow: '0px 1px 3px rgba(27,38,64,0.07), 0px 12px 24px -12px rgba(27,38,64,0.16)' }}
        >
          <SpecimenPaper />
          <View className="flex-row items-center gap-2.5">
            <ChipSymbol size={24} color="#596784" />
            <Text maxFontSizeMultiplier={1.3} className="flex-1 text-caption font-semibold uppercase tracking-widest text-[#485572]">
              {SAMPLE_CARD.document}
            </Text>
            <View className="rounded-full border border-[#D4DAE5] bg-white/80 px-2.5 py-0.5">
              <Text maxFontSizeMultiplier={1.3} className="text-caption font-semibold uppercase tracking-widest text-[#52617D]">
                Sample
              </Text>
            </View>
          </View>
          <View className={stacked ? 'items-start gap-3' : 'flex-row items-center gap-4'}>
            <Image source={SAMPLE_PHOTO} style={{ width: 68, height: 91 }} className="rounded-xl border border-black/10" resizeMode="cover" />
            <View className={stacked ? 'w-full gap-1.5' : 'min-w-0 flex-1 gap-1.5'}>
              <Text textBreakStrategy="balanced" className="font-heading text-title font-semibold text-[#1C2538]">{SAMPLE_CARD.name}</Text>
              <View className="flex-row items-center gap-1.5">
                <BadgeCheck color="#325EDA" size={16} />
                <Text maxFontSizeMultiplier={1.3} className="text-footnote font-medium text-[#425374]">{CHIP_LEVEL.name}</Text>
              </View>
            </View>
          </View>
          <View className="flex-row flex-wrap items-center justify-between gap-2 border-t border-[#263C64]/10 pt-3">
            <Text maxFontSizeMultiplier={1.3} className="text-caption text-[#536079]">
              Good until <Text className="font-semibold text-[#303E56]">{SAMPLE_CARD.goodUntil}</Text>
            </Text>
            <View className="flex-row items-center gap-1.5">
              <Text maxFontSizeMultiplier={1.3} className="text-caption font-semibold text-[#425374]">Level {CHIP_LEVEL.level}</Text>
              <Info color="#536789" size={14} />
            </View>
          </View>
        </View>
      </Pressable>
      <Text textBreakStrategy="balanced" className="px-1 text-footnote text-muted-foreground">
        {UNPROVED.title}. Scan your passport to get your own card.
      </Text>
    </View>
  );
}

// Two fans of engraved lines form the watermark. Drawing each fan as a single path
// keeps the ink light where adjacent curves meet.
const engraving = Array.from({ length: 22 }, (_, i) =>
  `M 150 ${12 + i * 2.4} C ${46 + i * 4} ${30 + i * 2} ${143 - i * 3.6} 141 ${5 + i * 4} 181`
).join(' ');
const counterprint = Array.from({ length: 18 }, (_, i) =>
  `M ${39 + i * 4} 0 C ${152 - i * 4} 58 ${42 + i * 4} 127 154 ${139 + i * 2.5}`
).join(' ');

/** White paper with a pearl tint and a fine watermark confined to the outer edge. */
function SpecimenPaper() {
  return (
    <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill} className="overflow-hidden rounded-3xl">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="paper" x1="0%" y1="0%" x2="35%" y2="100%">
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="0.5" stopColor="#FEFEFF" />
            <Stop offset="1" stopColor="#F6F8FB" />
          </LinearGradient>
          <RadialGradient id="pearl" cx="100%" cy="48%" rx="42%" ry="56%">
            <Stop offset="0" stopColor="#BAE9E8" stopOpacity={0.45} />
            <Stop offset="0.52" stopColor="#C5D4FF" stopOpacity={0.25} />
            <Stop offset="1" stopColor="#E1DCFE" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#paper)" />
        <Rect width="100%" height="100%" fill="url(#pearl)" />
      </Svg>
      <View className="absolute right-0 top-1/2 -mt-[92px]">
        <Svg width={136} height={184} viewBox="0 0 136 184">
          <Defs>
            <RadialGradient id="ink" gradientUnits="userSpaceOnUse" cx={138} cy={92} rx={104} ry={72}>
              <Stop offset="0" stopColor="#418AAB" stopOpacity={0.2} />
              <Stop offset="0.56" stopColor="#5E78C0" stopOpacity={0.13} />
              <Stop offset="1" stopColor="#8387C3" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Path d={engraving} stroke="url(#ink)" strokeWidth={0.48} fill="none" />
          <Path d={counterprint} stroke="url(#ink)" strokeWidth={0.4} fill="none" />
        </Svg>
      </View>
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
 * as a toast. The checked card is blue and a self-signed one stays plain (UnratedCard).
 * The passport photo kept on this phone (identity/portrait.ts) shows when there is one; initials stand in for it otherwise.
 */
export function IdentityCard({
  card,
  photo = null,
}: {
  card: IdentityCardData | null;
  photo?: string | null;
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
      accessibilityLabel={`${card.name}, ${card.document}, level ${CHIP_LEVEL.level}, ${CHIP_LEVEL.name}`}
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
          <View className="flex-row items-center gap-1 rounded-full bg-white/20 py-0.5 pl-2 pr-1.5">
            <Text maxFontSizeMultiplier={1.3} className="text-caption font-semibold text-white">
              Level {CHIP_LEVEL.level}
            </Text>
            <Info color="rgba(255,255,255,0.85)" size={13} />
          </View>
        </View>

        {/* who */}
        <View className="flex-row items-center gap-4">
          {photo !== null ? (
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
