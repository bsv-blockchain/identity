import { describe, expect, it } from 'vitest';
import { PREVIEWS, previewByKey } from './content';

describe('previews', () => {
  it('has the three previews, resolvable by key', () => {
    expect(PREVIEWS.map(p => p.title)).toEqual(['Share with a business', 'Recovery contacts', 'National eID providers']);
    for (const p of PREVIEWS) expect(previewByKey(p.key)).toBe(p);
    expect(previewByKey('nope')).toBeUndefined();
  });

  it('never uses wording the product must not claim', () => {
    const text = JSON.stringify(PREVIEWS).toLowerCase();
    for (const banned of ['unlink' + 'ab', 'zero-' + 'knowledge', 'anony' + 'mous']) expect(text).not.toContain(banned);
  });
});
