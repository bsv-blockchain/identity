import { Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { css } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { CreatingWallet } from './CreatingWallet';
import { WalletLock } from './WalletLock';
import type { SlideKey } from './content';
import { EASE_SWEEP, enter, loop, usePalette, useStill } from './motion';

const PASSPORT = require('../../../assets/images/welcome/passport-specimen.jpg');
const ARM = require('../../../assets/images/welcome/arm.png');
const STAGE = '0 0 340 260';
export type Scene = SlideKey | 'waiting' | 'lost' | 'cards' | 'key' | 'unlock' | 'paused' | 'setup' | 'creating';

const sway = css.keyframes({
  from: { transform: [{ translateY: 2 }, { rotate: '-0.7deg' }] },
  to: { transform: [{ translateY: -3 }, { rotate: '0.7deg' }] },
});
const scan = css.keyframes({
  '0%, 12%': { opacity: 0, top: '0%' },
  '18%': { opacity: 1 },
  '59%': { opacity: 1 },
  '66%, 100%': { opacity: 0, top: '94%' },
});
const settle = css.keyframes({
  from: { opacity: 0, transform: [{ translateY: -22 }, { rotate: '-5deg' }] },
  to: { opacity: 1, transform: [{ translateY: 0 }, { rotate: '0deg' }] },
});

// Fine lines echo the engraved patterns on the specimen. Leave the centre
// clear so the same stage works with both the photo and the vector objects.
function Backdrop() {
  const { bolt } = usePalette();
  return (
    <Svg viewBox={STAGE} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="halo">
          <Stop stopColor="#629BFF" stopOpacity={0.28} />
          <Stop offset="1" stopColor="#629BFF" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={170} cy={129} rx={167} ry={125} fill="url(#halo)" />
      <G transform="rotate(-17 170 130)" fill="none" stroke={bolt}>
        {Array.from({ length: 10 }, (_, n) => (
          <Ellipse key={n} cx={170} cy={130} rx={108 + n * 5} ry={101 - n * 3.2}
            strokeWidth={0.72} opacity={0.12 + n * 0.006} />
        ))}
      </G>
      <Path d="M56 59Q57 70 68 71Q57 72 56 83Q55 72 44 71Q55 70 56 59Z" fill={bolt} />
      <Path d="M282 154Q283 168 296 169Q283 170 282 184Q281 170 268 169Q281 168 282 154Z" fill="#F9AC20" />
      <Circle cx={72} cy={194} r={3.5} fill="#81ACFF" />
      <Circle cx={256} cy={44} r={3} fill={bolt} />
    </Svg>
  );
}

function Paper({ hand }: { hand: boolean }) {
  const { bolt } = usePalette();
  const still = useStill();
  return (
    <>
      {!hand && <Svg viewBox={STAGE} style={StyleSheet.absoluteFill}>
        <Path d="M83 47V29Q83 14 98 14H115M225 14H242Q257 14 257 29V47M83 213V231Q83 246 98 246H115M225 246H242Q257 246 257 231V213"
          stroke={bolt} strokeWidth={3} strokeLinecap="round" fill="none" />
      </Svg>}
      <View style={[styles.paper, hand ? styles.held : styles.flat]}>
        <Image source={PASSPORT} style={styles.full} resizeMode="cover" />
        {!hand && !still && (
          <Animated.View style={[styles.scan, loop(false, scan, 4400, { easing: EASE_SWEEP })]}>
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id="light" x1="0" y1="0" x2="0" y2="1">
                  <Stop stopColor="#21C8FF" stopOpacity={0} />
                  <Stop offset="0.8" stopColor="#49E1FF" stopOpacity={0.65} />
                  <Stop offset="0.9" stopColor="white" />
                  <Stop offset="1" stopColor="#008CFF" stopOpacity={0.3} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#light)" />
            </Svg>
          </Animated.View>
        )}
      </View>
      {hand && <Image source={ARM} style={styles.arm} resizeMode="contain" />}
    </>
  );
}

function Paint() {
  return (
    <Defs>
      <LinearGradient id="ink" x1="0" y1="0" x2="0.85" y2="1">
        <Stop stopColor="#579AFF" /><Stop offset="0.53" stopColor="#144FFF" /><Stop offset="1" stopColor="#102DA6" />
      </LinearGradient>
      <LinearGradient id="ice" x1="0" y1="0" x2="0.35" y2="1">
        <Stop stopColor="white" /><Stop offset="0.5" stopColor="#D5EBFF" /><Stop offset="1" stopColor="#8EB8FF" />
      </LinearGradient>
      <LinearGradient id="metal" x1="0" y1="0" x2="0.9" y2="1">
        <Stop stopColor="#FFF1A4" /><Stop offset="0.55" stopColor="#FFBE33" /><Stop offset="1" stopColor="#ED8616" />
      </LinearGradient>
    </Defs>
  );
}

function Card() {
  return (
    <G>
      <Rect width={144} height={92} rx={13} fill="url(#ice)" stroke="white" strokeWidth={2} />
      <Circle cx={35} cy={43} r={21} fill="#6BA0FF" />
      <Circle cx={35} cy={38} r={7} fill="white" />
      <Path d="M22 56Q24 46 35 46Q46 46 48 56Q35 67 22 56" fill="white" />
      <Path d="M70 34H123M70 46H106M70 58H91" stroke="#5489E6" strokeWidth={6} strokeLinecap="round" />
    </G>
  );
}

function Passport() {
  return (
    <G transform="rotate(-11 155 130)">
      <Rect x={92} y={38} width={132} height={182} rx={12} fill="#122779" />
      <Rect x={95} y={35} width={127} height={180} rx={11} fill="url(#ice)" />
      <Rect x={88} y={32} width={132} height={180} rx={11} fill="url(#ink)" stroke="#719FFF" />
      <Path d="M99 35V209" stroke="#1334A7" opacity={0.55} strokeWidth={2} />
      <G stroke="#FFDF87" strokeWidth={2.8} fill="none">
        <Circle cx={158} cy={113} r={34} />
        <Ellipse cx={158} cy={113} rx={15} ry={34} />
        <Path d="M124 113H192M129 95Q158 108 187 95M129 131Q158 118 187 131" />
        <Rect x={146} y={172} width={24} height={15} rx={3} />
        <Path d="M146 180H170" /><Circle cx={158} cy={180} r={4} fill="#1C52EE" />
      </G>
    </G>
  );
}

function Phone({ setup }: { setup: boolean }) {
  return (
    <G transform="rotate(-10 163 129)">
      <Rect x={106} y={17} width={116} height={225} rx={26} fill="#112D88" />
      <Rect x={103} y={14} width={116} height={225} rx={26} fill="url(#ink)" stroke="#9AC1FF" strokeWidth={2} />
      <Rect x={109} y={20} width={104} height={213} rx={21} fill="url(#ice)" />
      <Rect x={144} y={26} width={34} height={9} rx={5} fill="#152E70" />
      {setup ? (
        <G>
          <Path d="M144 99V84a17 17 0 0 1 34 0v15" fill="none" stroke="#3457BA" strokeWidth={8} />
          <Path d="M144 98V83a17 17 0 0 1 34 0v15" fill="none" stroke="#699EFF" strokeWidth={5} />
          <Rect x={133} y={94} width={57} height={46} rx={11} fill="#143190" />
          <Rect x={132} y={91} width={57} height={46} rx={11} fill="url(#ink)" stroke="#97C2FF" />
          <Circle cx={161} cy={111} r={6} fill="white" />
          <Path d="M161 112V122" stroke="white" strokeWidth={5} strokeLinecap="round" />
          {[0, 1, 2, 3].map(i => <Circle key={i} cx={140 + i * 14} cy={157} r={4} fill="#5685E4" />)}
        </G>
      ) : (
        <G>
          <G fill="none" stroke="#3B75FF">
            <Circle cx={161} cy={121} r={48} opacity={0.22} />
            <Circle cx={161} cy={121} r={32} opacity={0.45} />
          </G>
          <Circle cx={161} cy={121} r={15} fill="url(#ink)" stroke="white" strokeWidth={4} />
        </G>
      )}
      <Path d="M141 225H181" stroke="#648BDD" strokeWidth={4} strokeLinecap="round" />
    </G>
  );
}

// A separate layer lets the badge float a little above the pocket.
const bob = css.keyframes({
  from: { transform: [{ translateY: -2 }] },
  to: { transform: [{ translateY: 3 }] },
});

/** The key moves independently of the phone. No motion is needed to read the instructions. */
function SetupKey() {
  const still = useStill();
  return (
    <Animated.View style={[StyleSheet.absoluteFill, loop(still, bob, 2600, { alternate: true, easing: 'ease-in-out' })]}>
      <Svg viewBox={STAGE}>
        <Paint />
        <G transform="translate(177 196) rotate(-42)" fill="none" strokeLinejoin="round" strokeLinecap="round">
          <G stroke="#122677" opacity={0.18} strokeWidth={18} transform="translate(-2 9)">
            <Path d="M30 0H107M81 0V15M102 0V18" />
            <Circle r={27} />
          </G>
          <G stroke="#A86015" strokeWidth={18} transform="translate(-1 4)">
            <Path d="M30 0H107M81 0V15M102 0V18" />
            <Circle r={27} />
          </G>
          <Path d="M30 0H107M81 0V15M102 0V18" stroke="url(#metal)" strokeWidth={18} />
          <Circle r={27} stroke="url(#metal)" strokeWidth={18} />
          <Path d="M33 -6H105M-32 0A32 32 0 0 1 26 -18" stroke="#FFF7CF" strokeWidth={2.5} />
        </G>
      </Svg>
    </Animated.View>
  );
}

function PauseBadge() {
  const still = useStill();
  return (
    <Animated.View style={[StyleSheet.absoluteFill, loop(still, bob, 2400, { alternate: true, easing: 'ease-in-out' })]}>
      <Svg viewBox={STAGE}>
        <Paint />
        <G transform="translate(222 179) rotate(9)">
          <Circle cy={5} r={42} fill="#122677" opacity={0.22} />
          <Circle cy={3} r={40} fill="#BD701E" />
          <Circle r={40} fill="url(#metal)" stroke="#FFF5C9" strokeWidth={2} />
          <Circle r={34} fill="none" stroke="#FFF8D6" strokeOpacity={0.68} />
          <Path d="M-8 -12V12M8 -12V12" stroke="#754000" strokeWidth={9} strokeLinecap="round" />
        </G>
      </Svg>
    </Animated.View>
  );
}

function Wallet({ scene }: { scene: Scene }) {
  const still = useStill();
  const cards = scene === 'cards' || scene === 'waiting';
  const paused = scene === 'paused';
  return (
    <>
      <Svg viewBox={STAGE} style={StyleSheet.absoluteFill}>
        <Paint />
        <G transform="rotate(-10 170 130)">
          <Rect x={73} y={72} width={183} height={123} rx={20} fill="#122E92" />
          <Rect x={81} y={80} width={168} height={108} rx={14} fill="url(#ink)" />
        </G>
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, !still && { animationName: settle, animationDuration: 640, animationFillMode: 'both' }]}>
        <Svg viewBox={STAGE}>
          <Paint />
          <G transform={cards ? 'translate(109 92) rotate(9)' : 'translate(101 50) rotate(-5)'}><Card /></G>
        </Svg>
      </Animated.View>
      {!cards && <Svg viewBox={STAGE} style={StyleSheet.absoluteFill}>
        <Paint />
        <Rect x={78} y={105} width={183} height={114} rx={20} fill="#132B8D" />
        <Rect x={75} y={99} width={183} height={114} rx={19} fill="url(#ink)" stroke="#88B0FF" strokeWidth={1.5} />
        <Rect x={83} y={107} width={167} height={98} rx={14} fill="none" stroke="#BBDFFF" strokeDasharray="3 4" opacity={0.65} />
        {paused ? (
          <G stroke="#B6DAFF" fill="none" strokeWidth={2} opacity={0.85}>
            <Rect x={102} y={143} width={43} height={28} rx={4} />
            <Path d="M102 152H145M102 162H145" />
            <Circle cx={123.5} cy={157} r={7} fill="#336CFF" />
          </G>
        ) : <G>
          <Rect x={205} y={139} width={60} height={39} rx={15} fill="#102988" />
          <Rect x={205} y={136} width={60} height={38} rx={15} fill="url(#ice)" />
          <Circle cx={224} cy={155} r={7} fill="url(#ink)" />
        </G>}
      </Svg>}
      {paused && <PauseBadge />}
    </>
  );
}

function Seal({ scene }: { scene: Scene }) {
  const still = useStill();
  return (
    <Animated.View style={[StyleSheet.absoluteFill, enter(still, 190, 440)]}>
      <Svg viewBox={STAGE}>
        <Paint />
        {scene === 'check' ? <G transform="translate(222 176) rotate(9)">
          <Path d="M0 -46L42 -30V0Q42 36 0 56Q-42 36 -42 0V-30Z" fill="#102675" />
          <Path d="M0 -50L42 -34V-4Q42 32 0 52Q-42 32 -42 -4V-34Z" fill="url(#ice)" stroke="white" strokeWidth={2} />
          <Path d="M0 -40L33 -27V-4Q33 22 0 41Q-33 22 -33 -4V-27Z" fill="url(#ink)" />
          <Path d="M-16 -2L-5 10L16 -14" fill="none" stroke="white" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
        </G> : scene === 'lost' ? <G transform="translate(221 185) rotate(8)">
          <Path d="M-22 -8V-26a22 22 0 0 1 44 0V-8" stroke="#193DA0" strokeWidth={14} fill="none" />
          <Path d="M-22 -8V-28a22 22 0 0 1 44 0V-8" stroke="url(#ice)" strokeWidth={10} fill="none" />
          <Rect x={-39} y={-13} width={80} height={61} rx={14} fill="#B56B18" />
          <Rect x={-41} y={-17} width={80} height={61} rx={14} fill="url(#metal)" stroke="#FFF1AA" strokeWidth={2} />
          <Circle cy={9} r={9} fill="#633C19" /><Path d="M0 10V25" stroke="#633C19" strokeWidth={9} strokeLinecap="round" />
        </G> : <G transform="translate(181 126) rotate(-37)">
          <Path d="M-35 0H43V18M20 0V13" stroke="#905318" strokeWidth={18} strokeLinejoin="round" fill="none" />
          <Circle cx={-50} cy={0} r={25} fill="none" stroke="#905318" strokeWidth={17} />
          <Path d="M-35 -4H43V14M20 -4V9" stroke="url(#metal)" strokeWidth={17} strokeLinejoin="round" fill="none" />
          <Circle cx={-50} cy={-4} r={25} fill="none" stroke="url(#metal)" strokeWidth={17} />
        </G>}
      </Svg>
    </Animated.View>
  );
}

/** The object always stays visible. Motion never controls what can be read. */
export function Illustration({ scene, compact = false }: { scene: Scene; compact?: boolean }) {
  const still = useStill();
  const { height, fontScale } = useWindowDimensions();
  const { background } = usePalette();
  const small = height < 740 || fontScale > 1.25;
  const maxWidth = compact ? (small ? 164 : 236) : (small ? 236 : 340);
  const paper = scene === 'intro' || scene === 'read';
  return (
    <View pointerEvents="none" aria-hidden style={{ width: '100%', maxWidth, alignSelf: 'center' }}>
      <View style={styles.stage}>
        <Backdrop />
        {scene === 'creating' ? <CreatingWallet /> : scene === 'unlock' ? <WalletLock /> : (
          <Animated.View style={[StyleSheet.absoluteFill, enter(still, 0, 420)]}>
            <Animated.View style={[StyleSheet.absoluteFill, !compact && scene !== 'read' && loop(still, sway, 3200, { alternate: true, easing: 'ease-in-out' })]}>
              {paper ? <Paper hand={scene === 'intro'} /> : scene === 'check' || scene === 'lost' || scene === 'setup' ? (
                <Svg viewBox={STAGE}><Paint />{scene === 'check' ? <Passport /> : <Phone setup={scene === 'setup'} />}</Svg>
              ) : <Wallet scene={scene} />}
              {scene === 'setup' && <SetupKey />}
              {scene === 'waiting' && <Animated.View style={[StyleSheet.absoluteFill, loop(still, bob, 2000, { alternate: true, easing: 'ease-in-out' })]}>
                <Svg viewBox={STAGE}>
                  <Paint />
                  <Circle cx={236} cy={175} r={39} fill="url(#ink)" stroke="white" strokeWidth={5} />
                  <Path d="M236 153V175L251 183" stroke="white" strokeLinecap="round" strokeLinejoin="round" strokeWidth={6} fill="none" />
                </Svg>
              </Animated.View>}
              {(scene === 'check' || scene === 'lost' || scene === 'key') && <Seal scene={scene} />}
            </Animated.View>
          </Animated.View>
        )}
        {scene === 'intro' && (
          <View style={styles.fade}>
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
                  <Stop stopColor={background} stopOpacity={0} />
                  <Stop offset="0.84" stopColor={background} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#fade)" />
            </Svg>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Calculate height from the already constrained width, including on tablets.
  stage: { width: '100%', aspectRatio: 340 / 260, overflow: 'hidden' },
  // Extend past the clipping edge to cover fractional pixels at non-integer screen densities.
  fade: { position: 'absolute', bottom: -3, width: '100%', height: '23%' },
  full: { width: '100%', height: '100%' },
  paper: {
    position: 'absolute', borderRadius: 5, overflow: 'hidden',
    boxShadow: '0px 12px 24px -8px rgba(10,32,89,0.37)',
  },
  held: { width: '36%', height: '67%', top: '7%', left: '35%', transform: [{ rotate: '-8deg' }] },
  flat: { width: '41%', height: '76%', top: '12%', left: '29.5%' },
  arm: { position: 'absolute', width: '33%', height: '118%', left: '20%', top: '59%' },
  scan: { position: 'absolute', width: '100%', height: '10%' },
});
