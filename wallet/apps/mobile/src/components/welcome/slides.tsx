import { Image, Text, View, useColorScheme } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { BENEFITS, CHECKS, INTRO_TITLE, READ_CHIPS } from './content';
import { BENEFIT_ICONS, BadgeCheck, Check, Minus } from './icons';

/*
 * The four welcome slides, ported from prototype/components/welcome/act-*.tsx as static
 * layouts. The prototype's CSS keyframe loops (the sway and light sweep, the benefits
 * cross-fade, the pill wave, the ring and tick drawing) come next with Reanimated, and the
 * read slide's DocumentReveal after that.
 */

const PASSPORT = require('../../../assets/images/welcome/passport-specimen.jpg');
const ARM = require('../../../assets/images/welcome/arm.png');
const PORTRAIT = require('../../../assets/images/welcome/document-photo.jpg');

/** The intro's square stage (the prototype's h-56), and the arm at 42% of it; the PNG is 657 x 1800. */
const STAGE = 224;
const ARM_W = STAGE * 0.42;
/** The read slide's page width (the prototype's w-40); the specimen is 800 x 1135. */
const READ_W = 160;

/** Slide 0: a hand holding up a passport, then why any of it matters. */
export function ActIntro() {
  return (
    <View className="w-full items-center gap-6">
      {/* A square stage: the passport behind, the hand in front with its thumb over the page edge.
          Sizes follow the prototype's STAGE percentages, computed for a fixed stage so the
          images get real dimensions (Android does not size an absolute Image from % + aspectRatio). */}
      <View className="w-full items-center overflow-hidden" style={{ height: STAGE }} aria-hidden>
        <View style={{ width: STAGE, height: STAGE }}>
          <View
            className="absolute overflow-hidden rounded-[3px]"
            style={{
              left: STAGE * 0.37,
              top: STAGE * 0.07,
              height: STAGE * 0.58,
              width: STAGE * 0.409,
              // turned about its lower-left corner, the point the thumb holds
              transform: [{ rotate: '-6deg' }],
              transformOrigin: '0% 100%',
            }}
          >
            <Image source={PASSPORT} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
          </View>
          <Image
            source={ARM}
            style={{ position: 'absolute', left: STAGE * 0.2, top: STAGE * 0.55, width: ARM_W, height: (ARM_W * 1800) / 657 }}
            resizeMode="contain"
          />
        </View>
      </View>

      <View className="w-full gap-4">
        <Text className="font-heading text-[26px] leading-tight text-foreground">{INTRO_TITLE}</Text>
        {/* Static for now: all six, so the data-sharing line is always on screen. The animated
            version alternates the two groups of three in one place, as the prototype does. */}
        <View className="gap-3">
          {BENEFITS.map((b) => (
            <BenefitRow key={b.title} {...b} />
          ))}
        </View>
      </View>
    </View>
  );
}

function BenefitRow({ icon, title, body }: (typeof BENEFITS)[number]) {
  const Icon = BENEFIT_ICONS[icon];
  return (
    <View className="flex-row items-start gap-3">
      <View className="mt-0.5 size-9 items-center justify-center rounded-xl bg-secondary">
        <Icon className="text-muted-foreground" size={16} />
      </View>
      <View className="flex-1">
        <Text className="text-[14px] font-semibold leading-snug text-foreground">{title}</Text>
        <Text className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{body}</Text>
      </View>
    </View>
  );
}

/** Slide 1: the document is read; its fields arrive as chips beside it. */
export function ActRead() {
  return (
    <View className="h-72 w-full flex-row items-center justify-center gap-3">
      <View className="w-32 items-end gap-1.5">
        {READ_CHIPS.map((c) => (
          <View key={c} className="max-w-full flex-row items-center gap-1.5 rounded-full bg-positive px-2.5 py-1">
            <Check className="text-positive-foreground" size={12} strokeWidth={3} />
            <Text className="text-[11px] font-semibold text-positive-foreground" numberOfLines={1}>
              {c}
            </Text>
          </View>
        ))}
      </View>
      <View className="overflow-hidden rounded-md">
        {/* Explicit size: Android does not derive height from % width + aspectRatio. */}
        <Image source={PASSPORT} style={{ width: READ_W, height: (READ_W * 1135) / 800 }} resizeMode="cover" />
      </View>
    </View>
  );
}

/** Slide 2: the checks. Ones 0.1 does not run stay outlined with a dash. */
export function ActCheck() {
  return (
    <View className="h-72 w-full items-center justify-center" aria-hidden>
      <View className="flex-row flex-wrap items-center justify-center gap-2">
        {CHECKS.map((c) =>
          c.run ? (
            <View key={c.label} className="flex-row items-center gap-1.5 rounded-full border border-positive bg-positive px-3.5 py-1.5">
              <Check className="text-positive-foreground" size={12} strokeWidth={3} />
              <Text className="text-[11px] font-medium text-positive-foreground">{c.label}</Text>
            </View>
          ) : (
            <View key={c.label} className="flex-row items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5">
              <Minus className="text-muted-foreground/70" size={12} strokeWidth={3} />
              <Text className="text-[11px] font-medium text-muted-foreground/70">{c.label}</Text>
            </View>
          ),
        )}
      </View>
    </View>
  );
}

/** Slide 3: the proof lands, and it is yours: a DID and a certificate, no handles in 0.1. */
export function ActVerified() {
  const dark = useColorScheme() === 'dark';
  // Same values as --positive / --border / --positive-foreground in global.css; SVG strokes take colours, not classes.
  const positive = dark ? 'rgb(66,203,128)' : 'rgb(0,140,77)';
  const ring = dark ? 'rgb(33,33,35)' : 'rgb(224,222,219)';
  const tick = dark ? 'rgb(6,16,9)' : 'rgb(250,250,250)';
  return (
    <View className="h-72 w-full items-center justify-center" aria-hidden>
      <View className="size-52">
        <View className="absolute inset-5 overflow-hidden rounded-full bg-secondary">
          <Image source={PORTRAIT} className="h-full w-full" resizeMode="cover" />
        </View>
        <Svg viewBox="0 0 208 208" style={{ position: 'absolute', width: '100%', height: '100%' }}>
          <Circle cx={104} cy={104} r={86} fill="none" stroke={ring} strokeWidth={5} />
          <Circle cx={104} cy={104} r={86} fill="none" stroke={positive} strokeWidth={5} strokeLinecap="round" />
        </Svg>
        <View className="absolute -bottom-1 left-1/2 -ml-7 size-14 items-center justify-center rounded-full border-4 border-background bg-positive">
          <Svg viewBox="0 0 32 32" width={28} height={28}>
            <Path d="M8 17.5 13.5 23 24 10" fill="none" stroke={tick} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </View>
        <View className="absolute -right-2 top-2 flex-row items-center gap-1 rounded-full bg-gold px-2.5 py-1">
          <BadgeCheck color="#3a2600" size={12} />
          <Text className="text-[11px] font-semibold text-[#3a2600]">Verified</Text>
        </View>
      </View>
      <View className="absolute inset-x-0 bottom-1 flex-row justify-center gap-2">
        {['did:bsv:…', 'Passport certificate'].map((label) => (
          <View key={label} className="rounded-full border border-border bg-card px-2.5 py-1">
            <Text className="text-[11px] font-medium text-foreground">{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
