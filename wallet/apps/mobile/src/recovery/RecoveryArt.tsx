import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { css, type CSSKeyframesRule } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { EASE_OUT, usePalette, useStill, type Anim } from '@/components/welcome/motion';

type Scene = 'file' | 'phones' | 'helpers' | 'complete' | 'ready' | 'protect';

const tuck = css.keyframes({
  from: { opacity: 0, transform: [{ translateY: -18 }, { rotate: '-6deg' }] },
  to: { opacity: 1, transform: [{ translateY: 0 }, { rotate: '0deg' }] },
});
const arrive = css.keyframes({
  from: { opacity: 0, transform: [{ translateX: 24 }] },
  to: { opacity: 1, transform: [{ translateX: 0 }] },
});
const transfer = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateX: -48 }, { scale: 0.78 }] },
  '25%': { opacity: 1 },
  '75%': { opacity: 1 },
  '100%': { opacity: 0, transform: [{ translateX: 48 }, { scale: 0.78 }] },
});
const pop = css.keyframes({
  '0%': { opacity: 0, transform: [{ scale: 0.6 }] },
  '65%': { opacity: 1, transform: [{ scale: 1.08 }] },
  '100%': { opacity: 1, transform: [{ scale: 1 }] },
});

function Paint() {
  return (
    <Defs>
      <LinearGradient id="rim" x2="0.8" y2="1">
        <Stop stopColor="#92B8FF" /><Stop offset="1" stopColor="#254CB8" />
      </LinearGradient>
      <LinearGradient id="screen" x2="0.4" y2="1">
        <Stop stopColor="#FFFFFF" /><Stop offset="1" stopColor="#ABCFFF" />
      </LinearGradient>
      <LinearGradient id="blue" x2="1" y2="1">
        <Stop stopColor="#458FFF" /><Stop offset="1" stopColor="#123BDC" />
      </LinearGradient>
    </Defs>
  );
}

function Phone({ right }: { right?: boolean }) {
  return (
    <G transform={right ? 'translate(192 68) rotate(10)' : 'translate(72 68) rotate(-10)'}>
      <Rect x={-31} y={-54} width={62} height={110} rx={14} fill="#13296B" />
      <Rect x={-30} y={-54} width={60} height={108} rx={13} fill="url(#rim)" />
      <Rect x={-27} y={-51} width={54} height={102} rx={11} fill="url(#screen)" />
      <Rect x={-9} y={-48} width={18} height={5} rx={3} fill="#13296B" />
      <Rect x={-22} y={-14} width={44} height={29} rx={5} fill="url(#blue)" />
      <Circle cx={-12} cy={-3} r={4} fill="white" />
      <Path d="M-19 9a7 7 0 0 1 14 0" fill="#BDD9FF" />
      <Path d="M0 -3h15M0 4h9" stroke="#E7F5FF" strokeWidth={3} strokeLinecap="round" />
      <Path d="M-9 46H9" stroke="#6086D5" strokeWidth={2} strokeLinecap="round" />
    </G>
  );
}

function Portrait({ right }: { right?: boolean }) {
  return (
    <G transform={right ? 'translate(183 64) rotate(9)' : 'translate(81 64) rotate(-9)'}>
      <Circle r={45} fill={right ? '#FFE4CD' : '#C1E8FF'} stroke="white" strokeWidth={3} />
      <Path d="M-31 31Q-25 9 0 9T31 31Q0 57 -31 31" fill={right ? '#C55539' : '#2446CB'} />
      <Rect x={-18} y={-29} width={36} height={43} rx={18} fill={right ? '#955338' : '#F3B185'} />
      <Path d={right ? 'M-18 -9Q-28 -13 -20 -24Q-19 -37 -6 -33Q0 -41 10 -33Q25 -35 24 -19L18 -8L13 -20Q-1 -13 -14 -20Z'
        : 'M-18 2Q-34 -21 -13 -32Q11 -42 20 -19Q25 -5 16 7L13 -13Q1 -10 -10 -21Z'} fill="#17265B" />
      <Path d="M-7 -7v2M7 -7v2M-4 3q4 4 8 0" stroke="#221C32" strokeWidth={2.2} strokeLinecap="round" fill="none" />
    </G>
  );
}

/** Decorative, one-shot motion. The instructions remain complete without the art. */
export function RecoveryArt({ scene }: { scene: Scene }) {
  const still = useStill();
  const palette = usePalette();
  const { height, fontScale } = useWindowDimensions();
  const file = scene === 'file' || scene === 'ready';
  const phones = scene === 'phones' || scene === 'protect';
  function motion(animationName: CSSKeyframesRule, animationDelay: number): Anim | undefined {
    if (still) return;
    return { animationName, animationDelay, animationDuration: 680, animationTimingFunction: EASE_OUT, animationFillMode: 'both' };
  }

  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ alignSelf: 'center', width: height < 700 || fontScale > 1.25 ? 168 : 246, maxWidth: '100%', aspectRatio: 264 / 136 }}>
      <Svg viewBox="0 0 264 136">
        <Paint />
        <Ellipse cx={132} cy={123} rx={88} ry={6} fill={palette.bolt} opacity={0.09} />
        <Path d="M12 82Q79 -36 196 31T238 100" stroke={palette.bolt} strokeDasharray="2 6" strokeWidth={2} opacity={0.3} fill="none" />
        {file ? <Path d="M61 105V41Q61 30 72 30H108L120 41H192Q203 41 203 52V105Z" fill="#163BB2" />
          : phones ? <Phone /> : <Portrait />}
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, motion(file ? tuck : arrive, 100)]}>
        <Svg viewBox="0 0 264 136">
          <Paint />
          {file ? <G transform="rotate(-8 132 55)">
            <Rect x={79} y={15} width={109} height={76} rx={10} fill="url(#screen)" stroke="#97B9FF" />
            <Circle cx={103} cy={37} r={8} fill="#6699EF" />
            <Path d="M89 58a14 14 0 0 1 28 0" fill="#6699EF" />
            <Path d="M128 34h43M128 44h29" stroke="#8BB3FF" strokeWidth={5} strokeLinecap="round" />
          </G> : phones ? <Phone right /> : <Portrait right />}
        </Svg>
      </Animated.View>
      {file && <View style={StyleSheet.absoluteFill}>
        <Svg viewBox="0 0 264 136">
          <Defs>
            <LinearGradient id="folder" x2="0.3" y2="1">
              <Stop stopColor="#599FFF" /><Stop offset="1" stopColor="#163FED" />
            </LinearGradient>
          </Defs>
          <Path d="M56 75Q54 64 66 64H198Q210 64 208 75L202 111Q200 121 190 121H74Q64 121 62 111Z" fill="url(#folder)" stroke="#8AB8FF" />
          <Path d="M71 75H103" stroke="#B6DAFF" strokeWidth={4} strokeLinecap="round" />
        </Svg>
      </View>}
      {scene === 'phones' && !still && <Animated.View style={[StyleSheet.absoluteFill, motion(transfer, 290)]}>
        <Svg viewBox="0 0 264 136">
          <Rect x={108} y={51} width={48} height={34} rx={6} fill="#1748ED" stroke="white" strokeWidth={2} />
          <Circle cx={121} cy={68} r={5} fill="white" />
          <Path d="M132 65h15M132 71h10" stroke="#C6DFFF" strokeWidth={3} strokeLinecap="round" />
        </Svg>
      </Animated.View>}
      <Animated.View style={[StyleSheet.absoluteFill, motion(pop, scene === 'phones' ? 940 : 390)]}>
        <Svg viewBox="0 0 264 136">
          <Path d="M26 34l3 8 8 3-8 3-3 8-3-8-8-3 8-3ZM231 12l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="#FFB833" />
          <G transform={file ? 'translate(184 101)' : phones ? 'translate(132 68)' : 'translate(132 97)'}>
            <Circle r={23} stroke="white" strokeWidth={3} fill={scene === 'complete' || scene === 'ready' ? '#058555' : '#194BE9'} />
            {scene === 'protect' ? <Path d="M0 -14L12 -9V0Q12 9 0 15Q-12 9 -12 0V-9ZM0 -6V2M0 7V8" fill="none" stroke="white" strokeWidth={2.6} strokeLinecap="round" />
              : scene === 'file' ? <>
              <Path d="M-7 0v-6a7 7 0 0 1 14 0v6" stroke="white" strokeWidth={3} fill="none" />
              <Rect x={-11} y={-3} width={22} height={16} rx={4} fill="white" />
              <Path d="M0 3v4" stroke="#194BE9" strokeLinecap="round" strokeWidth={3} />
            </> : scene === 'helpers'
              ? <Path d="M0 12L-11 1C-19 -9 -6 -16 0 -8C6 -16 19 -9 11 1Z" fill="white" />
              : <Path d={phones ? 'M-10 -5H10L5 -10M10 5H-10L-5 10' : 'M-10 0L-3 7L11 -7'} stroke="white" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
          </G>
        </Svg>
      </Animated.View>
    </View>
  );
}
