/**
 * Which way to turn the scan guide, from the accelerometer (in g), so the guide and its text stay
 * upright for someone holding the phone on its side. The app is locked to portrait, so the
 * screen itself never reports a sideways phone.
 *
 * Returns degrees for a React Native rotate transform: 0, 90 (phone turned anticlockwise, top to
 * the left) or -90 (turned clockwise, top to the right). Hysteresis: it only switches once one
 * axis clearly dominates, and keeps the current way when the phone lies flat.
 */
export type Rotation = 0 | 90 | -90;

const CLEARLY = 0.25; // how much more one axis must carry than the other before switching

export function guideRotation(g: { x: number; y: number; z: number }, current: Rotation): Rotation {
  const ax = Math.abs(g.x);
  const ay = Math.abs(g.y);
  if (Math.max(ax, ay) < 0.5) return current; // flat: no way is up
  if (ax > ay + CLEARLY) return g.x < 0 ? -90 : 90;
  if (ay > ax + CLEARLY) return 0;
  return current;
}

/**
 * expo-sensors passes each platform's raw accelerometer sign through: Android's reaction force
 * (upright reads y = +1) and iOS CoreMotion's gravity (upright reads y = -1). This takes Android's.
 */
export function fromSensor(r: { x: number; y: number; z: number }, os: string): { x: number; y: number; z: number } {
  return os === 'ios' ? { x: -r.x, y: -r.y, z: -r.z } : { x: r.x, y: r.y, z: r.z };
}

const PAGE = 1.42; // TD3 data page, 125 x 88 mm
const FILL = 0.8; // of the camera area: room to hold the page at a focusable distance

/**
 * The guide's width and height before its rotation. Upright it spans 80% of the area's width;
 * turned a quarter, its long side runs along the area's height, so on-screen it is
 * `height` wide and `width` tall. Either way it stays inside 80% of the area.
 */
export function guideSize(area: { width: number; height: number }, rotation: Rotation): { width: number; height: number } {
  const [across, along] = rotation === 0 ? [area.width, area.height] : [area.height, area.width];
  const width = Math.min(FILL * across, FILL * along * PAGE);
  return { width, height: width / PAGE };
}
