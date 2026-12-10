import { describe, expect, it } from 'vitest';
import { fromSensor, guideRotation, guideSize } from './guideRotation';

// Accelerometer readings in g, as expo-sensors reports them: upright portrait reads about y = 1.
describe('guideRotation', () => {
  it('upright, flat or tilted a little: no rotation', () => {
    expect(guideRotation({ x: 0.02, y: 0.98, z: 0.1 }, 0)).toBe(0);
    expect(guideRotation({ x: 0.05, y: 0.1, z: 0.99 }, 0)).toBe(0);
    expect(guideRotation({ x: 0.45, y: 0.85, z: 0.2 }, 0)).toBe(0);
  });

  it('on its side: turns the guide a quarter, the text upright for the holder', () => {
    expect(guideRotation({ x: -0.97, y: 0.05, z: 0.2 }, 0)).toBe(-90);
    expect(guideRotation({ x: 0.97, y: -0.05, z: 0.2 }, 0)).toBe(90);
  });

  it('does not flicker near the diagonal: keeps the current way until clearly past it', () => {
    expect(guideRotation({ x: -0.72, y: 0.68, z: 0.1 }, 0)).toBe(0);
    expect(guideRotation({ x: -0.72, y: 0.68, z: 0.1 }, -90)).toBe(-90);
  });

  it('flat on a table keeps whatever it was', () => {
    expect(guideRotation({ x: 0.05, y: 0.05, z: 1 }, 90)).toBe(90);
  });
});

describe('fromSensor', () => {
  it("Android's reading is used as it is; iOS's (CoreMotion, opposite sign) is flipped to match", () => {
    expect(fromSensor({ x: 0.1, y: 0.98, z: 0.05 }, 'android')).toEqual({ x: 0.1, y: 0.98, z: 0.05 });
    expect(fromSensor({ x: 0.97, y: 0.02, z: -0.1 }, 'ios')).toEqual({ x: -0.97, y: -0.02, z: 0.1 });
  });

  it('the same pose turns the guide the same way on both', () => {
    // Turned clockwise (top to the right): Android reads x = -1, iOS x = +1.
    expect(guideRotation(fromSensor({ x: -0.98, y: 0, z: 0 }, 'android'), 0)).toBe(guideRotation(fromSensor({ x: 0.98, y: 0, z: 0 }, 'ios'), 0));
  });
});

describe('guideSize', () => {
  const area = { width: 400, height: 700 };

  it('upright: 80% of the width, the page shape (1.42 : 1)', () => {
    expect(guideSize(area, 0)).toEqual({ width: 320, height: 320 / 1.42 });
  });

  it('on its side: the page runs along the tall side, so it can be larger and the passport held farther', () => {
    const s = guideSize(area, 90);
    // Along the 700 side, capped so its on-screen width (its height, turned) fits 80% of 400.
    expect(s.width).toBeCloseTo(0.8 * 400 * 1.42);
    expect(s.width).toBeGreaterThan(guideSize(area, 0).width);
    expect(s.height).toBeLessThanOrEqual(0.8 * area.width); // its on-screen width still fits
  });

  it('never outgrows a short, wide area', () => {
    const s = guideSize({ width: 800, height: 300 }, 0);
    expect(s.height).toBeLessThanOrEqual(0.8 * 300 + 1e-9);
  });
});
