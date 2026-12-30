import { useColorScheme } from 'react-native';
import { css, cubicBezier, useReducedMotion, type CSSKeyframesRule } from 'react-native-reanimated';

type Easing = ReturnType<typeof cubicBezier> | 'linear' | 'ease-in-out';

/** One CSS animation as style props (Reanimated does not export its single-animation type). */
export type Anim = {
  animationName: CSSKeyframesRule;
  animationDuration: number;
  animationDelay: number;
  animationTimingFunction: Easing;
  animationIterationCount?: 'infinite' | number;
  animationDirection?: 'normal' | 'alternate';
  animationFillMode: 'both';
};

/** The prototype's settle curve: a quick arrival that eases into place. */
export const EASE_OUT = cubicBezier(0.16, 1, 0.3, 1);
/** For the reader's light crossing a page. */
export const EASE_SWEEP = cubicBezier(0.4, 0, 0.6, 1);

/** True when the system asks for less motion: callers render their finished state instead. */
export function useStill(): boolean {
  return useReducedMotion();
}

/** A looping animation as a style, or nothing when motion is reduced. */
export function loop(
  still: boolean,
  name: CSSKeyframesRule,
  duration: number,
  options: { delay?: number; easing?: Easing; alternate?: boolean } = {},
): Anim | undefined {
  if (still) return undefined;
  return {
    animationName: name,
    animationDuration: duration,
    animationDelay: options.delay ?? 0,
    animationTimingFunction: options.easing ?? EASE_OUT,
    animationIterationCount: 'infinite',
    animationDirection: options.alternate ? 'alternate' : 'normal',
    animationFillMode: 'both',
  };
}

/** A one-off entrance (fade and rise), played each time its element mounts. */
export const ENTER = css.keyframes({
  from: { opacity: 0, transform: [{ translateY: 8 }] },
  to: { opacity: 1, transform: [{ translateY: 0 }] },
});

export function enter(still: boolean, delay: number, duration = 500): Anim | undefined {
  if (still) return undefined;
  return {
    animationName: ENTER,
    animationDuration: duration,
    animationDelay: delay,
    animationTimingFunction: EASE_OUT,
    animationFillMode: 'both',
  };
}

/**
 * Theme colours for what cannot take a class (SVG strokes and gradients, animated views).
 * Same values as global.css.
 */
export function usePalette() {
  const dark = useColorScheme() === 'dark';
  return dark
    ? {
        background: 'rgb(11,11,13)',
        border: 'rgb(33,33,35)',
        bolt: 'rgb(14,133,255)',
        positive: 'rgb(66,203,128)',
        positiveForeground: 'rgb(6,16,9)',
        mutedForeground: 'rgb(152,152,156)',
      }
    : {
        background: 'rgb(244,243,240)',
        border: 'rgb(224,222,219)',
        bolt: 'rgb(6,68,255)',
        positive: 'rgb(0,140,77)',
        positiveForeground: 'rgb(250,250,250)',
        mutedForeground: 'rgb(99,99,104)',
      };
}
