import { StyleSheet } from 'react-native';
import Animated, { css } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { loop, useStill } from './motion';

const stage = '0 0 340 260';
const hover = css.keyframes({
  from: { transform: [{ translateY: 3 }, { rotate: '-1deg' }] },
  to: { transform: [{ translateY: -5 }, { rotate: '1deg' }] },
});
const shadow = css.keyframes({
  from: { opacity: 0.9, transform: [{ scaleX: 1 }] },
  to: { opacity: 0.5, transform: [{ scaleX: 0.84 }] },
});
const glint = css.keyframes({
  '0%, 24%': { opacity: 0, transform: [{ translateX: -11 }, { translateY: -3 }, { scale: 0.4 }] },
  '44%': { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
  '64%, 100%': { opacity: 0, transform: [{ translateX: 10 }, { translateY: 5 }, { scale: 0.4 }] },
});

const shackle = 'M125 114V82a43 43 0 0 1 86 0v32';
const keyhole = 'M160 163a16 16 0 1 1 16 0l4 19q1 5-5 5h-14q-6 0-5-5Z';

/** The shackle stays closed throughout the loop. Only the system check can dismiss the lock. */
export function WalletLock() {
  const still = useStill();
  const breathe = (frames: typeof hover) => loop(still, frames, 2900, { alternate: true, easing: 'ease-in-out' });
  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, breathe(shadow)]}>
        <Svg viewBox={stage}>
          <Defs>
            <RadialGradient id="shade">
              <Stop stopColor="#0A2167" stopOpacity={0.28} />
              <Stop offset="1" stopColor="#0A2167" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse cx={171} cy={238} rx={83} ry={12} fill="url(#shade)" />
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, breathe(hover)]}>
        <Svg viewBox={stage} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="steel" x1="0%" y1="0%" x2="95%" y2="30%">
              <Stop stopColor="#859AD2" />
              <Stop offset="0.22" stopColor="#FAFFFF" />
              <Stop offset="0.46" stopColor="#B6D1FF" />
              <Stop offset="0.73" stopColor="#FFFFFF" />
              <Stop offset="1" stopColor="#91ACE3" />
            </LinearGradient>
            <LinearGradient id="edge" x2="16%" y2="100%">
              <Stop stopColor="#A6DEFF" />
              <Stop offset="0.46" stopColor="#548CFF" />
              <Stop offset="1" stopColor="#102D96" />
            </LinearGradient>
            <LinearGradient id="enamel" x2="65%" y2="100%">
              <Stop stopColor="#79C7FF" />
              <Stop offset="0.32" stopColor="#357BFF" />
              <Stop offset="0.72" stopColor="#104DFF" />
              <Stop offset="1" stopColor="#1631C6" />
            </LinearGradient>
            <ClipPath id="lockFace">
              <Rect x={90} y={98} width={156} height={114} rx={26} />
            </ClipPath>
          </Defs>
          <G transform="rotate(-8 170 130)">
            <G fill="none">
              <Path d={shackle} stroke="#526DA9" strokeWidth={25} transform="translate(2 2)" />
              <Path d={shackle} stroke="url(#steel)" strokeWidth={23} />
              <Path d="M118 97V82a50 50 0 0 1 100 0v15" stroke="white" strokeOpacity={0.75} strokeWidth={3} />
              <Path d="M133 100V82a35 35 0 0 1 70 0v18" stroke="#698AC7" strokeOpacity={0.45} strokeWidth={4} />
            </G>
            <Rect x={93} y={102} width={158} height={117} rx={29} fill="#11277B" />
            <Rect x={89} y={97} width={160} height={119} rx={28} fill="url(#edge)" />
            <Rect x={90} y={98} width={156} height={114} rx={26} fill="url(#enamel)" />
            <G clipPath="url(#lockFace)" fill="none" stroke="#C1F2FF" strokeOpacity={0.28} strokeWidth={0.65}>
              {Array.from({ length: 22 }, (_, i) => (
                <Ellipse key={i} cx={246} cy={182} rx={56} ry={29} transform={`rotate(${i * 180 / 22} 246 182)`} />
              ))}
            </G>
            <Path d="M94 133v-8q0-24 24-24h98" stroke="#D3F9FF" strokeOpacity={0.7} strokeWidth={2} fill="none" strokeLinecap="round" />
            <Path d={keyhole} stroke="#82B7FF" strokeWidth={3} transform="translate(0 2)" />
            <Path d={keyhole} stroke="#122DA2" strokeWidth={4} fill="url(#steel)" />
          </G>
        </Svg>
        <Animated.View style={[styles.glint, loop(still, glint, 5800, { easing: 'ease-in-out' })]}>
          <Svg viewBox="0 0 32 32">
            <Path d="M16 0Q17 15 32 16Q17 17 16 32Q15 17 0 16Q15 15 16 0Z" fill="white" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  glint: { position: 'absolute', width: '10%', aspectRatio: 1, top: '9%', left: '47%' },
});
