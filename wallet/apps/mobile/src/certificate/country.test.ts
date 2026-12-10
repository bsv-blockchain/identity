import { describe, expect, it } from 'vitest';
import { country } from './country';

describe('country', () => {
  it('names an ISO alpha-3 code and gives its flag', () => {
    expect(country('NLD')).toEqual({ name: 'Netherlands', flag: '🇳🇱' });
    expect(country('KOR').flag).toBe('🇰🇷');
  });

  it("knows ICAO's passport-only codes: D is Germany, GBD a British variant", () => {
    expect(country('D')).toEqual({ name: 'Germany', flag: '🇩🇪' });
    expect(country('GBD').flag).toBe('🇬🇧');
    expect(country('XXA')).toEqual({ name: 'Stateless', flag: null });
  });

  it('falls back to the code, without a flag, for anything else', () => {
    expect(country('UTO')).toEqual({ name: 'UTO', flag: null });
    expect(country('')).toEqual({ name: '', flag: null });
  });

  it('ignores filler and case', () => {
    expect(country('D<<')).toEqual(country('D'));
    expect(country('nld')).toEqual(country('NLD'));
  });
});
