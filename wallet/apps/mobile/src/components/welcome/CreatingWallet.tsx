import { StyleSheet, View } from 'react-native';
import Animated, { css } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { loop, useStill } from './motion';

const stage = '0 0 340 260';
const cycle = 4800;
const float = css.keyframes({
  '0%, 100%': { transform: [{ translateY: 2 }, { rotate: '-1deg' }] },
  '50%': { transform: [{ translateY: -4 }, { rotate: '1deg' }] },
});
const fan = css.keyframes({
  '0%, 100%': { transform: [{ translateY: 8 }, { rotate: '2deg' }] },
  '44%': { transform: [{ translateY: -8 }, { rotate: '-7deg' }] },
});
const lift = css.keyframes({
  '0%, 100%': { transform: [{ translateY: 8 }, { rotate: '-2deg' }] },
  '56%': { transform: [{ translateY: -10 }, { rotate: '4deg' }] },
});
const glint = css.keyframes({
  '0%, 37%, 76%, 100%': { opacity: 0, transform: [{ scale: 0.4 }] },
  '55%': { opacity: 1, transform: [{ scale: 1 }] },
});
const pulse = css.keyframes({
  '0%, 68%, 100%': { opacity: 0.3, transform: [{ scale: 0.85 }] },
  '34%': { opacity: 1, transform: [{ scale: 1.1 }] },
});

/** Decorative cards only. Neither card uses real wallet data or indicates a completed step. */
export function CreatingWallet() {
  const still = useStill();
  const motion = (frames: typeof float) => loop(still, frames, cycle, { easing: 'ease-in-out' });
  return (
    <>
      <Svg viewBox={stage} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="ground">
            <Stop stopColor="#0A2167" stopOpacity={0.25} />
            <Stop offset="1" stopColor="#0A2167" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={170} cy={235} rx={101} ry={13} fill="url(#ground)" />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, motion(float)]}>
        <Svg viewBox={stage} style={StyleSheet.absoluteFill}>
          <G transform="rotate(-7 170 130)">
            <Rect x={77} y={73} width={182} height={123} rx={21} fill="#1438AB" stroke="#719AFF" strokeWidth={2} />
            <Rect x={82} y={80} width={172} height={110} rx={16} fill="#0B226F" />
          </G>
        </Svg>
        <Animated.View style={[StyleSheet.absoluteFill, motion(fan)]}>
          <Svg viewBox={stage}>
            <Defs>
              <LinearGradient id="gold" x2="95%" y2="65%">
                <Stop stopColor="#FFEDAA" /><Stop offset="0.5" stopColor="#FFC244" /><Stop offset="1" stopColor="#EC861E" />
              </LinearGradient>
            </Defs>
            <G transform="rotate(-12 165 104)">
              <Rect x={95} y={46} width={143} height={92} rx={14} fill="#DA821C" />
              <Rect x={95} y={43} width={143} height={92} rx={14} fill="url(#gold)" stroke="#FFF4C7" strokeWidth={2} />
              <Path d="M111 55H218" stroke="#FFF5C9" strokeWidth={2} strokeLinecap="round" />
            </G>
          </Svg>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, motion(lift)]}>
          <Svg viewBox={stage}>
            <Defs>
              <LinearGradient id="porcelain" x2="60%" y2="100%">
                <Stop stopColor="white" /><Stop offset="0.6" stopColor="#DEECFF" /><Stop offset="1" stopColor="#8EB8FF" />
              </LinearGradient>
            </Defs>
            <G transform="rotate(5 170 112)">
              <Rect x={102} y={66} width={143} height={92} rx={14} fill="#244B9E" opacity={0.3} />
              <Rect x={102} y={62} width={143} height={92} rx={14} fill="url(#porcelain)" stroke="white" strokeWidth={2} />
              <Circle cx={132} cy={90} r={17} fill="#699EFF" />
              <Circle cx={132} cy={86} r={6} fill="white" />
              <Path d="M121 100Q123 93 132 93Q141 93 143 100Q132 109 121 100" fill="white" />
              <Path d="M163 83H226M163 96H202" stroke="#6892DB" strokeWidth={6} strokeLinecap="round" />
            </G>
          </Svg>
        </Animated.View>
        <Svg viewBox={stage} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="leather" x1="0%" y1="0%" x2="65%" y2="100%">
              <Stop stopColor="#72BBFF" /><Stop offset="0.35" stopColor="#367AFF" />
              <Stop offset="0.75" stopColor="#114DFF" /><Stop offset="1" stopColor="#182FAD" />
            </LinearGradient>
            <LinearGradient id="clasp" x2="30%" y2="100%">
              <Stop stopColor="#FFFFFF" /><Stop offset="1" stopColor="#A6CBFF" />
            </LinearGradient>
            <ClipPath id="pocket">
              <Rect x={76} y={104} width={186} height={108} rx={22} />
            </ClipPath>
          </Defs>
          <G transform="rotate(-4 170 156)">
            <Rect x={79} y={109} width={186} height={109} rx={22} fill="#11277B" />
            <Rect x={76} y={104} width={186} height={108} rx={22} fill="url(#leather)" stroke="#81BBFF" strokeWidth={1.5} />
            <G clipPath="url(#pocket)" fill="none" stroke="#BAE4FF" strokeOpacity={0.22} strokeWidth={0.65}>
              {Array.from({ length: 28 }, (_, i) => (
                <Ellipse key={i} cx={238} cy={160} rx={75} ry={38} transform={`rotate(${i * 180 / 28} 238 160)`} />
              ))}
            </G>
            <Rect x={84} y={112} width={170} height={92} rx={15} stroke="#CFECFF" opacity={0.7}
              strokeWidth={1.2} strokeDasharray="3 4" fill="none" />
            <G stroke="#DFEEFF" strokeWidth={2.2} fill="none">
              <Rect x={105} y={146} width={37} height={24} rx={4} />
              <Path d="M105 154H142M105 162H142" />
              <Circle cx={123.5} cy={158} r={6} fill="#356EFF" />
            </G>
            <Rect x={207} y={141} width={61} height={42} rx={15} fill="#0F2A8D" />
            <Rect x={206} y={136} width={61} height={42} rx={15} fill="url(#clasp)" stroke="white" strokeWidth={1.5} />
            <Circle cx={227} cy={157} r={10} fill="#4673D5" />
            <Circle cx={227} cy={156} r={8} fill="#FFBC3A" stroke="#FFF1AA" strokeWidth={2} />
          </G>
        </Svg>
        <Animated.View style={[styles.glint, motion(glint)]}>
          <Svg viewBox="0 0 32 32">
            <Path d="M16 0Q17 15 32 16Q17 17 16 32Q15 17 0 16Q15 15 16 0Z" fill="white" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </>
  );
}

/** Indeterminate activity, independent of how long the system prompts take. */
export function SetupActivity() {
  const still = useStill();
  return (
    <View className="mt-3 flex-row justify-center gap-2" aria-hidden>
      {[0, 1, 2].map(i => (
        <Animated.View key={i} className="size-2 rounded-full bg-bolt"
          style={loop(still, pulse, 1600, { delay: i * 180, easing: 'ease-in-out' })} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  glint: { position: 'absolute', width: '9%', aspectRatio: 1, top: '51%', left: '59%' },
});
