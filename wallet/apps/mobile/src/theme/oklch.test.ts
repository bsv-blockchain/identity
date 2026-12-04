import { describe, expect, it } from 'vitest';
import { oklchToHex } from './oklch';

describe('oklchToHex', () => {
  it('maps white and black', () => {
    expect(oklchToHex('oklch(1 0 0)')).toBe('#ffffff');
    expect(oklchToHex('oklch(0 0 0)')).toBe('#000000');
  });
  it('maps the sRGB red primary (CSS Color 4 reference: oklch(0.627955 0.257683 29.2339) = #ff0000)', () => {
    expect(oklchToHex('oklch(0.627955 0.257683 29.2339)')).toBe('#ff0000');
  });
  it('encodes alpha', () => {
    expect(oklchToHex('oklch(1 0 0 / 9%)')).toBe('#ffffff17');
  });
  it('rejects non-oklch input', () => {
    expect(() => oklchToHex('#fff')).toThrow();
  });
});
