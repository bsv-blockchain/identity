import { useState } from 'react';
import Animated, { FadeInDown, css, useReducedMotion } from 'react-native-reanimated';
import { Sheet } from '../Sheet';
import { Button } from '../ui';
import { Image, Pressable, StyleSheet, Text, View, useColorScheme, useWindowDimensions } from 'react-native';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { localDay } from '@/i18n';
import { CHIP_LEVEL, SELF_SIGNED, UNCHECKED_ISSUER, expiryLabel, expiryState, type IdentityCardData } from '@/identity/card';
import { haptic } from '@/platform/haptics';
import { ChipSymbol } from '../flow/ChipSymbol';
import { BadgeCheck, Info, ShieldQuestion, IdCard, EyeOff, TriangleAlert } from '../icons';

const SAMPLE_PHOTO = require('../../../assets/images/welcome/document-photo.jpg');

const SAMPLE_CARD = { name: 'Clara Bennett', document: 'Passport', goodUntil: '18 Sep 2034' };

/** The specimen has its own white finish so it stays distinct from a checked passport. */
export function SampleIdentityCard() {
  const [open, show] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  // Reserve space for the page and card insets, portrait and gap before fitting the surname.
  const still = useReducedMotion();
  const stacked = width - 160 < 116 * fontScale;
  return (
    <View className="gap-2.5">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Example passport. See how it works"
        onPress={() => { void haptic.select(); show(true); }}
        style={({ pressed }) => ({ transform: [{ scale: pressed && !still ? 0.985 : 1 }] })}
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
                Example
              </Text>
            </View>
          </View>
          <View className={stacked ? 'items-start gap-3' : 'flex-row items-center gap-4'}>
            <Image source={SAMPLE_PHOTO} style={{ width: 68, height: 91 }} className="rounded-xl border border-black/10" resizeMode="cover" />
            <View className={stacked ? 'w-full gap-1.5' : 'min-w-0 flex-1 gap-1.5'}>
              <Text textBreakStrategy="balanced" className="font-heading text-title font-semibold text-[#1C2538]">{SAMPLE_CARD.name}</Text>
              <View className="flex-row items-center gap-1.5">
                <IdCard color="#325EDA" size={16} />
                <Text maxFontSizeMultiplier={1.3} className="text-footnote font-medium text-[#425374]">Example passport</Text>
              </View>
            </View>
          </View>
          <View className="flex-row flex-wrap items-center justify-between gap-2 border-t border-[#263C64]/10 pt-3">
            <Text maxFontSizeMultiplier={1.3} className="text-footnote text-[#536079]">
              Good until <Text className="font-semibold text-[#303E56]">{localDay('2034-09-18', SAMPLE_CARD.goodUntil)}</Text>
            </Text>
            <View className="flex-row items-center gap-1.5">
              <Text maxFontSizeMultiplier={1.3} className="text-footnote font-semibold text-[#284CC4]">See how it works</Text>
              <Info color="#536789" size={14} />
            </View>
          </View>
        </View>
      </Pressable>
      <Sheet open={open} onClose={() => { void haptic.select(); show(false); }} centered
        icon={<IdCard size={30} className="text-bolt" />} title="An example passport"
        body="Clara’s card is a sample. Save your 24 words, then scan your own passport to add a card. You can sign it on this phone or use a verification service if one is set up.">
        <Button label="Got it" onPress={() => { void haptic.select(); show(false); }} />
      </Sheet>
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
function SpecimenPaper({ silver = false }: { silver?: boolean } = {}) {
  return (
    <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill} className="overflow-hidden rounded-3xl">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="paper" x1="0%" y1="0%" x2="35%" y2="100%">
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="0.5" stopColor={silver ? '#E7EDF6' : '#FEFEFF'} />
            <Stop offset="1" stopColor={silver ? '#CEDBE8' : '#F6F8FB'} />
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

const shine = css.keyframes({
  from: { transform: [{ translateX: -180 }, { rotate: '18deg' }], opacity: 0 },
  '45%': { opacity: 0.13 },
  to: { transform: [{ translateX: 630 }, { rotate: '18deg' }], opacity: 0 },
});

export function cardStatus(card: IdentityCardData) {
  return card.warning ? { name: card.warning, meaning: 'Check the latest status with the issuer before using this card.' }
    : card.issuerUnchecked ? UNCHECKED_ISSUER : card.selfSigned ? SELF_SIGNED : CHIP_LEVEL;
}

export function IdentityCard({ card, photo = null, hidden = false, onOpen, issuer }: {
  card: IdentityCardData; photo?: string | null; hidden?: boolean; onOpen?: () => void; issuer?: string;
}) {
  const [open, show] = useState(false);
  const still = useReducedMotion();
  const { fontScale, width } = useWindowDimensions();
  const compact = width < 360 || fontScale > 1.25;
  const expired = expiryState(card.expires, new Date())?.kind === 'expired';
  const blue = !card.selfSigned && !card.issuerUnchecked && !card.warning && !expired;
  const status = cardStatus(card);
  const Badge = card.warning || expired ? TriangleAlert : blue ? BadgeCheck : card.issuerUnchecked ? ShieldQuestion : IdCard;
  const ink = blue ? '#FFFFFF' : '#1D2D48';
  const muted = blue ? '#E1EBFF' : '#3D526E';
  const title = hidden ? 'Details hidden' : card.name;
  return (
    <Animated.View entering={still ? undefined : FadeInDown.duration(280)}>
      <View className="rounded-3xl" style={{ backgroundColor: blue ? '#1646DE' : '#DFE7F5', boxShadow: '0px 12px 26px -13px rgba(20,40,90,0.28)' }}>
        {blue ? <><CardGradient /><Guilloche /></> : <SpecimenPaper silver />}
        {!still && <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill} className="overflow-hidden rounded-3xl">
          <Animated.View style={{ width: 90, height: '150%', top: '-25%', backgroundColor: 'white', opacity: 0,
            animationName: shine, animationDuration: 760, animationIterationCount: 1 }} />
        </View>}
        <Pressable disabled={hidden} accessibilityRole={hidden ? undefined : 'button'} accessibilityHint={hidden ? 'Use Show card details to reveal this card' : onOpen ? 'Open card details' : 'Explain card checks'}
          onPress={() => { void haptic.tap(); if (onOpen) onOpen(); else show(true); }}
          className="gap-5 px-5 pt-5 pb-2 active:opacity-80">
          <View className="flex-row items-center gap-3">
            <ChipSymbol size={24} color={muted} />
            <Text className="flex-1 text-footnote font-semibold uppercase tracking-widest" style={{ color: muted }}>
              {hidden ? 'Passport' : card.document}
            </Text>
          </View>
          <View className={compact ? 'gap-3' : 'flex-row items-center gap-4'}>
            {!hidden && photo ? <Portrait photo={photo} className="aspect-[3/4] w-[68px] rounded-xl" /> :
              <View className="h-[86px] w-[68px] items-center justify-center rounded-xl bg-white/30">
                {hidden ? <EyeOff size={23} color={ink} /> : <Text className="font-heading text-title" style={{ color: ink }}>{card.initials}</Text>}
              </View>}
            <View className={compact ? 'gap-1' : 'min-w-0 flex-1 gap-1'}>
              <Text className="font-heading text-title font-semibold" style={{ color: ink }}>{title}</Text>
              {!hidden && issuer && <Text style={{ color: muted }} className="text-footnote">{issuer}</Text>}
            </View>
          </View>
          {!hidden && <Expiry card={card} onGradient={blue} />}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityHint="See what was checked" onPress={() => { void haptic.select(); show(true); }}
          className="mx-5 mb-2 min-h-12 flex-row items-center gap-2 border-t border-white/40 py-2 active:opacity-70">
          <Badge color={ink} size={17} />
          <Text style={{ color: ink }} className="flex-1 text-callout font-semibold">{status.name}</Text>
          <Info color={ink} size={17} />
        </Pressable>
      </View>
      <Sheet open={open} onClose={() => { void haptic.select(); show(false); }} centered title={status.name}
        icon={<Badge size={30} className="text-bolt" />} body={status === CHIP_LEVEL ? undefined : status.meaning}>
        {status === CHIP_LEVEL && <View className="gap-4 pb-4">
          <View className="gap-1">
            <Text className="text-body font-semibold text-foreground">What the issuer checked</Text>
            <Text className="text-callout text-muted-foreground">The country’s signature is valid. The signed passport data hasn’t changed.</Text>
          </View>
          <View className="gap-1">
            <Text className="text-body font-semibold text-foreground">What this can’t tell you</Text>
            <Text className="text-callout text-muted-foreground">The chip could be a copy. This check can’t tell who’s holding the passport. A face check is separate.</Text>
          </View>
        </View>}
        <Button label="Got it" onPress={() => { void haptic.select(); show(false); }} />
      </Sheet>
    </Animated.View>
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

function Expiry({ card, onGradient = false }: { card: IdentityCardData; onGradient?: boolean }) {
  const state = expiryState(card.expires, new Date());
  if (state === null) return null;
  const label = expiryLabel(state, card.expires ? localDay(card.expires, card.goodUntil) : card.goodUntil);
  if (state.kind === 'valid') {
    return (
      <Text maxFontSizeMultiplier={1.3} className={onGradient ? 'text-footnote text-white' : 'text-footnote text-[#354964]'}>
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
