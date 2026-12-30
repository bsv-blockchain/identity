import { describe, expect, it } from 'vitest';
import { SLIDES } from './content';

const visible = SLIDES.map(s => s.title + ' ' + s.body).join('\n');
const allCopy = [visible, ...SLIDES.flatMap(s => [s.info.title, s.info.body])].join('\n');

describe('welcome copy', () => {
  it.each([
    /nothing leaves/i,
    /processed offline/i,
    /no signal/i,
    /never your name/i,
    /no document data is uploaded/i,
    /matches your face|face match/i,
    /people you trust/i,
    /@\w+/,
    /any handle/i,
  ])('makes no claim matching %s', (re) => {
    expect(allCopy).not.toMatch(re);
  });

  it('keeps the verification service and recovery words visible without opening help', () => {
    expect(visible).toMatch(/verification service checks your passport details/);
    expect(visible).toMatch(/24 words/);
    expect(visible).toMatch(/identity file in separate safe places/);
  });

  it('explains the limits of the passport checks', () => {
    expect(allCopy).toMatch(/doesn’t compare your face, test whether the chip was copied or check the printed page/);
  });

  it('gives each illustration one short explanation and optional help', () => {
    expect(SLIDES.map(s => s.key)).toEqual(['intro', 'read', 'check', 'verified']);
    for (const slide of SLIDES) {
      expect(slide.body.split(' ').length).toBeLessThanOrEqual(20);
      expect(slide.info.body).toBeTruthy();
    }
  });
});
