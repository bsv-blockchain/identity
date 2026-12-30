import { Platform, View } from 'react-native';
import Animated, { css } from 'react-native-reanimated';
import { EASE_OUT, usePalette, useStill } from '../welcome/motion';
import { ChipSymbol } from './ChipSymbol';

/*
 * How to hold the phone to read the chip, as a small loop: the closed passport, and the phone
 * coming down onto it where its reader is. iPhones read from the top edge, so the phone's top
 * rests halfway down the cover; most Android phones read from the middle of the back, so the
 * phone sits over the middle of the cover. While a read runs (`reading`), the phone stays put
 * and the signal rings keep pulsing. With reduced motion, the phone is shown in place.
 */

const W = 240;
const H = 190;
const COVER = { left: 66, top: 14, width: 108, height: 150 };
const PHONE = { width: 78, height: 150 };
const IOS = Platform.OS === 'ios';
/** Where the phone rests, and where its reader is (the rings' centre). */
const REST = IOS ? { left: (W - PHONE.width) / 2, top: COVER.top + COVER.height / 2 } : { left: (W - PHONE.width) / 2, top: COVER.top };
const READER = IOS ? { x: W / 2, y: REST.top + 8 } : { x: W / 2, y: COVER.top + COVER.height / 2 };

const SEARCH = css.keyframes({
  '0%, 100%': { transform: [{ translateY: -10 }] },
  '50%': { transform: [{ translateY: 24 }] },
});

const ARRIVE = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: 70 }] },
  '18%, 76%': { opacity: 1, transform: [{ translateY: 0 }] },
  '92%, 100%': { opacity: 0, transform: [{ translateY: 70 }] },
});

const RING = css.keyframes({
  '0%': { opacity: 0.55, transform: [{ scale: 0.35 }] },
  '100%': { opacity: 0, transform: [{ scale: 1.5 }] },
});

export function HoldPhoneArt({ reading = false, searching = false }: { reading?: boolean; searching?: boolean }) {
  const still = useStill();
  const { bolt, background, border } = usePalette();
  const loop = !still && !reading;
  return (
    <View aria-hidden style={{ width: W, height: H, alignSelf: 'center', overflow: 'hidden' }}>
      {/* the closed passport, with the chip symbol on its cover */}
      <View
        style={{ position: 'absolute', ...COVER, borderRadius: 10, backgroundColor: 'rgb(110,30,44)', alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 22 }}
      >
        <ChipSymbol size={30} color="rgb(222,186,112)" />
      </View>

      {/* the phone, face up: the reader is on its back, so it is drawn over the cover */}
      <Animated.View
        style={[
          { position: 'absolute', ...REST, ...PHONE, borderRadius: 16, borderWidth: 3, borderColor: border, backgroundColor: background, boxShadow: '0px 12px 24px -10px rgba(0,0,0,0.45)' },
          searching && !still ? { animationName: SEARCH, animationDuration: 3200, animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' } :
          loop ? { animationName: ARRIVE, animationDuration: 3800, animationIterationCount: 'infinite', animationTimingFunction: EASE_OUT, animationFillMode: 'both' } : undefined,
        ]}
      >
        <View style={{ alignSelf: 'center', marginTop: 6, width: 22, height: 4, borderRadius: 2, backgroundColor: border }} />
      </Animated.View>

      {/* the signal, at the reader */}
      {!still &&
        [0, 1, 2].map((i) => (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              left: READER.x - 34,
              top: READER.y - 34,
              width: 68,
              height: 68,
              borderRadius: 34,
              borderWidth: 2,
              borderColor: bolt,
              animationName: RING,
              animationDuration: 1500,
              animationDelay: i * 500 + (reading ? 0 : 900),
              animationIterationCount: 'infinite',
              animationTimingFunction: 'ease-out',
              animationFillMode: 'both',
            }}
          />
        ))}
    </View>
  );
}
