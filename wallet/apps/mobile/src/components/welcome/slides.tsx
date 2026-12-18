import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import Animated, { css } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { BENEFITS, CHECKS, INTRO_TITLE, READ_CHIPS } from './content';
import { BENEFIT_ICONS, BadgeCheck, Check, Minus } from './icons';
import { useRoomy } from '../layout';
import { CYCLE, EASE_IN_OUT, EASE_SWEEP, HOLD_CYCLE, loop, usePalette, useStill, type Anim } from './motion';

/*
 * The four welcome slides, ported from prototype/components/welcome/act-*.tsx with the
 * prototype's keyframe loops (prototype/app/globals.css, `fr-*`) on Reanimated 4's CSS
 * animations. Each slide is keyed by its index in WelcomeFlow, so its loop starts from the
 * first frame whenever it is shown. With reduced motion on, every slide shows its finished
 * state: the hand held still, all six benefits, every check that runs in green, the ring
 * closed.
 *
 * The read slide uses the prototype's earlier light sweep rather than its DocumentReveal,
 * which this app does not have.
 */

const PASSPORT = require('../../../assets/images/welcome/passport-specimen.jpg');
const ARM = require('../../../assets/images/welcome/arm.png');
const PORTRAIT = require('../../../assets/images/welcome/document-photo.jpg');

/** The intro's square stage (the prototype's h-56), and the arm at 42% of it; the PNG is 657 x 1800. */
const STAGE = 224;
const ARM_W = STAGE * 0.42;
const PAGE_H = STAGE * 0.58;
/** The read slide's page width (the prototype's w-40); the specimen is 800 x 1135. */
const READ_W = 160;
const READ_H = (READ_W * 1135) / 800;

/** A soft drop shadow under a page or chip, as the prototype's. */
const PAGE_SHADOW = '0px 18px 40px -14px rgba(6, 12, 40, 0.5)';
const CHIP_SHADOW = '0px 6px 14px -6px rgba(0, 0, 0, 0.35)';

/* ---------------------------------------------------------------- slide 0 */

/** The arm and page rise together, are held, and sink again. */
const HOLD = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: STAGE * 0.42 }] },
  '11%, 88%': { opacity: 1, transform: [{ translateY: 0 }] },
  '100%': { opacity: 0, transform: [{ translateY: STAGE * 0.42 }] },
});

/** The small movement a real hand cannot help making. */
const SWAY = css.keyframes({
  '0%, 100%': { transform: [{ rotate: '-1.1deg' }, { translateY: 0 }] },
  '35%': { transform: [{ rotate: '0.5deg' }, { translateY: -STAGE * 0.015 }] },
  '70%': { transform: [{ rotate: '-0.4deg' }, { translateY: STAGE * 0.008 }] },
});

/** The reader's light crossing the page once while it is held still. */
const SWEEP_BAND = 16;
const HOLD_SWEEP = css.keyframes({
  '0%, 20%': { opacity: 0, transform: [{ translateY: -SWEEP_BAND * 0.4 }] },
  '25%': { opacity: 1 },
  '44%': { opacity: 1, transform: [{ translateY: SWEEP_BAND * 11.5 }] },
  '49%, 100%': { opacity: 0, transform: [{ translateY: SWEEP_BAND * 11.5 }] },
});

/**
 * Benefits in two groups of three: each group staggers in, holds, and leaves together before
 * the next arrives, so three lines are on screen at a time. One block per position, because a
 * shared block with staggered delays would also stagger the exits.
 */
const benefitIn = (inFrom: number, inAt: number, holdTo: number, outAt: number) =>
  css.keyframes({
    [`0%, ${inFrom}%`]: { opacity: 0, transform: [{ translateY: 9 }] },
    [`${inAt}%, ${holdTo}%`]: { opacity: 1, transform: [{ translateY: 0 }] },
    [`${outAt}%, 100%`]: { opacity: 0, transform: [{ translateY: -5 }] },
  });
const BENEFIT_KEYFRAMES = [
  benefitIn(12, 17, 42, 47),
  benefitIn(17, 22, 42, 47),
  benefitIn(22, 27, 42, 47),
  benefitIn(49, 54, 86, 93),
  benefitIn(54, 59, 86, 93),
  benefitIn(59, 64, 86, 93),
];
const GROUP = 3;

/** Slide 0: a hand holding up a passport, then why any of it matters. */
export function ActIntro() {
  const still = useStill();
  const palette = usePalette();
  // Wide screens: the hand and passport on the left, why it matters on the right, as the web
  // prototype lays it out from its sm breakpoint.
  const wide = useRoomy();
  return (
    <View className="w-full items-center gap-6" style={wide ? { flexDirection: 'row', gap: 40 } : undefined}>
      {/* A square stage: the passport behind, the hand in front with its thumb over the page edge.
          Sizes follow the prototype's STAGE percentages, computed for a fixed stage so the
          images get real dimensions (Android does not size an absolute Image from % + aspectRatio). */}
      <View className="items-center overflow-hidden" style={wide ? { width: STAGE + 40, height: STAGE + 40, justifyContent: 'center' } : { width: '100%', height: STAGE }} aria-hidden>
        <Animated.View style={[{ width: STAGE, height: STAGE }, loop(still, HOLD, HOLD_CYCLE)]}>
          <Animated.View
            style={[
              { width: STAGE, height: STAGE, transformOrigin: '50% 100%' },
              still ? { transform: [{ rotate: '-1.1deg' }] } : loop(still, SWAY, HOLD_CYCLE * 0.55, { easing: 'ease-in-out', alternate: true }),
            ]}
          >
            <View
              style={{
                position: 'absolute',
                left: STAGE * 0.37,
                top: STAGE * 0.07,
                height: PAGE_H,
                width: STAGE * 0.409,
                borderRadius: 3,
                boxShadow: PAGE_SHADOW,
                // turned about its lower-left corner, the point the thumb holds
                transform: [{ rotate: '-6deg' }],
                transformOrigin: '0% 100%',
              }}
            >
              <View className="h-full w-full overflow-hidden rounded-[3px]">
                <Image source={PASSPORT} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                {!still && (
                  <Animated.View
                    style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: SWEEP_BAND }, loop(still, HOLD_SWEEP, HOLD_CYCLE, { easing: EASE_SWEEP })]}
                  >
                    <LightBand />
                  </Animated.View>
                )}
              </View>
            </View>
            <Image
              source={ARM}
              style={{ position: 'absolute', left: STAGE * 0.2, top: STAGE * 0.55, width: ARM_W, height: (ARM_W * 1800) / 657 }}
              resizeMode="contain"
            />
          </Animated.View>
        </Animated.View>
        {/* The forearm fades into the page instead of being cut off at the stage's edge; the
            fade starts below the passport so its shadow stays whole. */}
        <Svg style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: STAGE * 0.18 }} width="100%" height={STAGE * 0.18}>
          <Defs>
            <LinearGradient id="armFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={palette.background} stopOpacity={0} />
              <Stop offset="1" stopColor={palette.background} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#armFade)" />
        </Svg>
      </View>

      <View className="gap-4" style={wide ? { flex: 1 } : { width: '100%' }}>
        <Text accessibilityRole="header" textBreakStrategy="balanced" className="font-heading text-display text-foreground">
          {INTRO_TITLE}
        </Text>
        {still ? (
          <View className="gap-3">
            {BENEFITS.map((b) => (
              <BenefitRow key={b.title} {...b} />
            ))}
          </View>
        ) : (
          <BenefitGroups />
        )}
      </View>
    </View>
  );
}

/**
 * Both groups occupy the same place: the first sets the height in flow, the second sits over
 * it, and the column is as tall as the taller group so nothing below moves as they swap.
 */
function BenefitGroups() {
  const [height, setHeight] = useState(0);
  const groups = [BENEFITS.slice(0, GROUP), BENEFITS.slice(GROUP, GROUP * 2)];
  return (
    <View style={{ minHeight: height }}>
      {groups.map((group, g) => (
        <View
          key={g}
          className="gap-3"
          style={g === 0 ? undefined : { position: 'absolute', left: 0, right: 0, top: 0 }}
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            setHeight((prev) => Math.max(prev, h));
          }}
        >
          {group.map((b, j) => (
            <Animated.View key={b.title} style={loop(false, BENEFIT_KEYFRAMES[g * GROUP + j]!, HOLD_CYCLE)}>
              <BenefitRow {...b} />
            </Animated.View>
          ))}
        </View>
      ))}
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
        <Text textBreakStrategy="balanced" className="text-callout font-semibold text-foreground">{title}</Text>
        <Text textBreakStrategy="balanced" className="mt-0.5 text-footnote text-muted-foreground">{body}</Text>
      </View>
    </View>
  );
}

/** The reader's light: a thin cyan band, brightest in the middle. */
function LightBand() {
  return (
    <Svg width="100%" height="100%" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="sweep" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="rgb(72,214,236)" stopOpacity={0} />
          <Stop offset="0.45" stopColor="rgb(72,214,236)" stopOpacity={0.3} />
          <Stop offset="0.5" stopColor="rgb(205,244,250)" stopOpacity={0.9} />
          <Stop offset="0.55" stopColor="rgb(72,214,236)" stopOpacity={0.3} />
          <Stop offset="1" stopColor="rgb(72,214,236)" stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#sweep)" />
    </Svg>
  );
}

/* ---------------------------------------------------------------- slide 1 */

/** The page arrives, is read, and leaves. */
const DOC = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: 16 }, { scale: 0.96 }] },
  '10%, 90%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  '100%': { opacity: 0, transform: [{ translateY: 16 }, { scale: 0.96 }] },
});

/** The light crossing the page. */
const READ_BAND = 20;
const READ_SWEEP = css.keyframes({
  '0%, 9%': { opacity: 0, transform: [{ translateY: -READ_BAND * 0.6 }] },
  '13%': { opacity: 1 },
  '40%': { opacity: 1, transform: [{ translateY: READ_BAND * 11 }] },
  '46%, 100%': { opacity: 0, transform: [{ translateY: READ_BAND * 11 }] },
});

/** A field leaving the page and settling beside it. */
const CHIP = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateX: 22 }, { translateY: 10 }, { scale: 0.82 }] },
  '6%': { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1.06 }] },
  '10%, 84%': { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
  '96%, 100%': { opacity: 0, transform: [{ translateX: 8 }, { translateY: 4 }, { scale: 0.94 }] },
});

/** Slide 1: the document is read; its fields arrive as chips beside it, one at a time as the light passes. */
export function ActRead() {
  const still = useStill();
  return (
    <View className="h-72 w-full flex-row items-center justify-center gap-3">
      <View className="w-32 items-end gap-1.5">
        {READ_CHIPS.map((c, i) => (
          <Animated.View
            key={c}
            style={[{ maxWidth: '100%', boxShadow: CHIP_SHADOW, borderRadius: 999 }, loop(still, CHIP, CYCLE, { delay: 900 + i * 380 })]}
          >
            <View className="flex-row items-center gap-1.5 rounded-full bg-positive px-2.5 py-1">
              <Check className="text-positive-foreground" size={12} strokeWidth={3} />
              <Text maxFontSizeMultiplier={1.3} className="text-[11px] font-semibold text-positive-foreground" numberOfLines={1}>
                {c}
              </Text>
            </View>
          </Animated.View>
        ))}
      </View>
      <Animated.View style={[{ borderRadius: 6, boxShadow: PAGE_SHADOW }, loop(still, DOC, CYCLE)]}>
        <View className="overflow-hidden rounded-md">
          {/* Explicit size: Android does not derive height from % width + aspectRatio. */}
          <Image source={PASSPORT} style={{ width: READ_W, height: READ_H }} resizeMode="cover" />
          {!still && (
            <Animated.View
              style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: READ_BAND }, loop(still, READ_SWEEP, CYCLE, { easing: EASE_SWEEP })]}
            >
              <LightBand />
            </Animated.View>
          )}
        </View>
      </Animated.View>
    </View>
  );
}

/* ---------------------------------------------------------------- slide 2 */

/** The green fill arriving behind a label. */
const FILL = css.keyframes({
  '0%, 4%': { opacity: 0, transform: [{ scale: 0.9 }] },
  '10%': { opacity: 1, transform: [{ scale: 1.04 }] },
  '14%, 88%': { opacity: 1, transform: [{ scale: 1 }] },
  '98%, 100%': { opacity: 0, transform: [{ scale: 0.96 }] },
});
/** Two labels cross-fading, so the only thing in flight is opacity. */
const LABEL_OUT = css.keyframes({
  '0%, 6%': { opacity: 1 },
  '12%, 90%': { opacity: 0 },
  '99%, 100%': { opacity: 1 },
});
const LABEL_IN = css.keyframes({
  '0%, 6%': { opacity: 0 },
  '12%, 90%': { opacity: 1 },
  '99%, 100%': { opacity: 0 },
});

/** Slide 2: the checks light up in a wave. Ones 0.1 does not run stay outlined with a dash. */
export function ActCheck() {
  const still = useStill();
  const palette = usePalette();
  return (
    <View className="h-72 w-full items-center justify-center" aria-hidden>
      <View className="flex-row flex-wrap items-center justify-center gap-2">
        {CHECKS.map((c, i) => {
          if (!c.run) {
            return (
              <View key={c.label} className="flex-row items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5">
                <Minus className="text-muted-foreground/70" size={12} strokeWidth={3} />
                <Text maxFontSizeMultiplier={1.3} className="text-[11px] font-medium text-muted-foreground/70">{c.label}</Text>
              </View>
            );
          }
          if (still) {
            return (
              <View key={c.label} className="flex-row items-center gap-1.5 rounded-full border border-positive bg-positive px-3.5 py-1.5">
                <Check className="text-positive-foreground" size={12} strokeWidth={3} />
                <Text maxFontSizeMultiplier={1.3} className="text-[11px] font-medium text-positive-foreground">{c.label}</Text>
              </View>
            );
          }
          // The wave crosses the cloud in reading order, a little over a second end to end.
          const delay = 500 + i * 110;
          return (
            <View key={c.label} className="rounded-full border border-border px-3.5 py-1.5">
              <Animated.View
                style={[{ position: 'absolute', top: -1, left: -1, right: -1, bottom: -1, borderRadius: 999, backgroundColor: palette.positive }, loop(still, FILL, CYCLE, { delay })]}
              />
              {/* The unchecked label carries an invisible tick, which sizes the pill, so the
                  checked label (tick, gap, label) fits without overflowing. */}
              <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6 }, loop(still, LABEL_OUT, CYCLE, { delay, easing: 'linear' })]}>
                <Check className="text-muted-foreground opacity-0" size={12} strokeWidth={3} />
                <Text maxFontSizeMultiplier={1.3} className="text-[11px] font-medium text-muted-foreground">{c.label}</Text>
              </Animated.View>
              <Animated.View
                style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, loop(still, LABEL_IN, CYCLE, { delay, easing: 'linear' })]}
              >
                <Check className="text-positive-foreground" size={12} strokeWidth={3} />
                <Text maxFontSizeMultiplier={1.3} className="text-[11px] font-medium text-positive-foreground">{c.label}</Text>
              </Animated.View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- slide 3 */

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * Reanimated runs CSS animations on SVG elements from their `style` (its SVG support animates
 * props such as strokeDashoffset), but react-native-svg's prop types have no `style`.
 */
const svgAnim = (anim: Anim | undefined) => (anim ? ({ style: anim } as object) : {});

const RING_R = 86;
const RING_LENGTH = 2 * Math.PI * RING_R;
/** Measured on the tick path, with a little slack so the stroke fully clears. */
const TICK_LENGTH = 74;

/** The portrait arrives first and leaves last. */
const PORTRAIT_IN = css.keyframes({
  '0%': { opacity: 0, transform: [{ scale: 0.82 }] },
  '8%': { opacity: 1, transform: [{ scale: 1.04 }] },
  '14%, 86%': { opacity: 1, transform: [{ scale: 1 }] },
  '98%, 100%': { opacity: 0, transform: [{ scale: 0.86 }] },
});
/** The ring drawing itself clockwise around the portrait. */
const RING = css.keyframes({
  '0%, 8%': { strokeDashoffset: RING_LENGTH },
  '38%, 90%': { strokeDashoffset: 0 },
  '100%': { strokeDashoffset: RING_LENGTH },
});
/** The disc behind the tick, which must not sit there empty waiting for it. */
const TICK_PLATE = css.keyframes({
  '0%, 30%': { opacity: 0, transform: [{ scale: 0.6 }] },
  '37%': { opacity: 1, transform: [{ scale: 1.1 }] },
  '43%, 88%': { opacity: 1, transform: [{ scale: 1 }] },
  '98%, 100%': { opacity: 0, transform: [{ scale: 0.8 }] },
});
/** The tick stroking in after the ring closes. */
const TICK = css.keyframes({
  '0%, 34%': { strokeDashoffset: TICK_LENGTH },
  '48%, 90%': { strokeDashoffset: 0 },
  '100%': { strokeDashoffset: TICK_LENGTH },
});
/** The badge and the chips arriving once the tick is drawn. */
const POP = css.keyframes({
  '0%, 46%': { opacity: 0, transform: [{ scale: 0.7 }] },
  '54%': { opacity: 1, transform: [{ scale: 1.08 }] },
  '60%, 88%': { opacity: 1, transform: [{ scale: 1 }] },
  '98%, 100%': { opacity: 0, transform: [{ scale: 0.9 }] },
});

/**
 * Slide 3: the proof lands, and it is yours: a DID and a certificate, no handles in 0.1.
 * Strict order, because the sequence is the argument: the face arrives, the ring closes, the
 * tick lands, and only then does anything say verified.
 */
export function ActVerified() {
  const still = useStill();
  const { positive, border, positiveForeground } = usePalette();
  return (
    <View className="h-72 w-full items-center justify-center" aria-hidden>
      <View className="size-52">
        <Animated.View style={[{ position: 'absolute', top: 20, left: 20, right: 20, bottom: 20 }, loop(still, PORTRAIT_IN, CYCLE)]}>
          <View className="h-full w-full overflow-hidden rounded-full bg-secondary">
            <Image source={PORTRAIT} className="h-full w-full" resizeMode="cover" />
          </View>
        </Animated.View>
        {/* Turned a quarter so the ring starts drawing from the top. */}
        <Svg viewBox="0 0 208 208" style={{ position: 'absolute', width: '100%', height: '100%', transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={104} cy={104} r={RING_R} fill="none" stroke={border} strokeWidth={5} />
          <AnimatedCircle
            cx={104}
            cy={104}
            r={RING_R}
            fill="none"
            stroke={positive}
            strokeWidth={5}
            strokeLinecap="round"
            strokeDasharray={`${RING_LENGTH} ${RING_LENGTH}`}
            strokeDashoffset={0}
            {...svgAnim(loop(still, RING, CYCLE, { easing: EASE_IN_OUT }))}
          />
        </Svg>
        <View className="absolute -bottom-1 left-1/2 -ml-7 size-14">
          <Animated.View style={[{ width: '100%', height: '100%' }, loop(still, TICK_PLATE, CYCLE)]}>
            <View className="h-full w-full items-center justify-center rounded-full border-4 border-background bg-positive">
              <Svg viewBox="0 0 32 32" width={28} height={28}>
                <AnimatedPath
                  d="M8 17.5 13.5 23 24 10"
                  fill="none"
                  stroke={positiveForeground}
                  strokeWidth={3.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={`${TICK_LENGTH} ${TICK_LENGTH}`}
                  strokeDashoffset={0}
                  {...svgAnim(loop(still, TICK, CYCLE))}
                />
              </Svg>
            </View>
          </Animated.View>
        </View>
        {/* the verified mark, the one place gold appears */}
        <Animated.View style={[{ position: 'absolute', right: -8, top: 8, boxShadow: CHIP_SHADOW, borderRadius: 999 }, loop(still, POP, CYCLE, { delay: 100 })]}>
          <View className="flex-row items-center gap-1 rounded-full bg-gold px-2.5 py-1">
            <BadgeCheck color="#3a2600" size={12} />
            <Text maxFontSizeMultiplier={1.3} className="text-[11px] font-semibold text-[#3a2600]">Verified</Text>
          </View>
        </Animated.View>
      </View>
      <View className="absolute inset-x-0 bottom-1 flex-row justify-center gap-2">
        {['did:bsv:…', 'Passport certificate'].map((label, i) => (
          <Animated.View key={label} style={loop(still, POP, CYCLE, { delay: 500 + i * 250 })}>
            <View className="rounded-full border border-border bg-card px-2.5 py-1">
              <Text maxFontSizeMultiplier={1.3} className="text-[11px] font-medium text-foreground">{label}</Text>
            </View>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}
