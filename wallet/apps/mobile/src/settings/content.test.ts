import { describe, expect, it } from 'vitest';
import { APPEARANCES, DELETE_COPY, maskKey, parseAppearance, settingsFooter } from './content';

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
  const all = [settingsFooter('local'), settingsFooter('remote'), DELETE_COPY.title, DELETE_COPY.body, DELETE_COPY.confirm].join('\n');

  // The prototype's footer says everything is on this phone and nowhere else. 0.1 keeps wallet
  // data on a storage server, the certifier keeps DIDs and serials, and the DID is on chain.
  it.each([/nowhere else/i, /only on this phone/i, /handles?/i])('makes no claim matching %s', (re) => {
    expect(all).not.toMatch(re);
  });

  it('says where the data lives', () => {
    expect(settingsFooter('remote')).toMatch(/storage server/);
    expect(settingsFooter('remote')).toMatch(/blockchain/);
    expect(settingsFooter('local')).toMatch(/certificates are on this phone/);
    expect(settingsFooter('local')).not.toMatch(/storage server/);
  });

  it('says a reinstall loses certificates kept on this phone', () => {
    expect(settingsFooter('local')).toMatch(/not the certificates/);
  });

  it('says the recovery phrase brings the wallet back, but not certificates kept here', () => {
    expect(DELETE_COPY.body).not.toMatch(/can't restore/);
    expect(DELETE_COPY.body).toMatch(/recovery phrase/);
    expect(DELETE_COPY.body).toMatch(/certificates that were kept on this phone are gone/);
    expect(DELETE_COPY.body).toMatch(/blockchain/);
    expect(DELETE_COPY.body).toMatch(/certificates/);
  });
});
