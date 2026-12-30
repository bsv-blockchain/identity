import { describe, expect, it } from 'vitest';
import { PREVIEWS, previewByKey } from './content';

describe('previews', () => {
  it('only lists features that still use a static preview', () => {
    expect(PREVIEWS.map(p => p.title)).toEqual(['National eID providers']);
    for (const p of PREVIEWS) expect(previewByKey(p.key)).toBe(p);
    expect(previewByKey('share')).toBeUndefined();
    expect(previewByKey('nope')).toBeUndefined();
  });

  it('never uses wording the product must not claim', () => {
    const text = JSON.stringify(PREVIEWS).toLowerCase();
    for (const banned of ['unlink' + 'ab', 'zero-' + 'knowledge', 'anony' + 'mous']) expect(text).not.toContain(banned);
  });
});
