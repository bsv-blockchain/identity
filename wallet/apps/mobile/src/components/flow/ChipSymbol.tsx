import Svg, { Circle, Line, Rect } from 'react-native-svg';

/**
 * The ICAO e-passport symbol printed on the cover of a passport with a chip: a rectangle with a
 * circle in the middle between two lines. Drawn in `color` at `size` wide.
 */
export function ChipSymbol({ size = 28, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={(size * 2) / 3} viewBox="0 0 30 20" accessibilityLabel="Chip symbol">
      <Rect x="1" y="1" width="28" height="18" rx="1.5" fill="none" stroke={color} strokeWidth={1.6} />
      <Line x1="1" y1="6.5" x2="29" y2="6.5" stroke={color} strokeWidth={1.4} />
      <Line x1="1" y1="13.5" x2="29" y2="13.5" stroke={color} strokeWidth={1.4} />
      <Circle cx="15" cy="10" r="4.2" fill="none" stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}
