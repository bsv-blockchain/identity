import { describe, expect, it } from 'vitest';
import { APPEARANCES, DELETE_COPY, SETTINGS_FOOTER, maskKey, parseAppearance } from './content';

describe('maskKey', () => {
  it('shows the head and tail of an identity key', () => {
    expect(maskKey('028de4df94f92b18f4d287a5ffaf38bf76f106daefd9333e229e591f0731bf0839')).toBe('028de4…0839');
  });

  it('leaves a short value whole', () => {
    expect(maskKey('abc')).toBe('abc');
  });
});

describe('parseAppearance', () => {
  it('reads a stored choice', () => {
    expect(parseAppearance('dark')).toBe('dark');
    expect(parseAppearance('light')).toBe('light');
  });

  it('follows the phone for anything else, including nothing stored', () => {
    expect(parseAppearance(null)).toBe('system');
    expect(parseAppearance('')).toBe('system');
    expect(parseAppearance('sepia')).toBe('system');
  });

  it('offers system, light and dark, in that order', () => {
    expect(APPEARANCES.map((a) => a.value)).toEqual(['system', 'light', 'dark']);
  });
});

describe('settings copy', () => {
  const all = [SETTINGS_FOOTER, DELETE_COPY.title, DELETE_COPY.body, DELETE_COPY.confirm].join('\n');

  // The prototype's footer says everything is on this phone and nowhere else. 0.1 keeps wallet
  // data on a storage server, the certifier keeps DIDs and serials, and the DID is on chain.
  it.each([/nowhere else/i, /only on this phone/i, /handles?/i])('makes no claim matching %s', (re) => {
    expect(all).not.toMatch(re);
  });

  it('says where the data lives', () => {
    expect(SETTINGS_FOOTER).toMatch(/storage server/);
    expect(SETTINGS_FOOTER).toMatch(/blockchain/);
  });

  it('says deleting cannot be undone in this version', () => {
    expect(DELETE_COPY.body).toMatch(/can't restore/);
    expect(DELETE_COPY.body).toMatch(/blockchain/);
  });
});
