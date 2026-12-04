import { describe, expect, it } from 'vitest';
import { BENEFITS, CHECKS, INTRO_TITLE, READ_CHIPS, SLIDES } from './content';

const allCopy = [
  INTRO_TITLE,
  ...BENEFITS.flatMap((b) => [b.title, b.body]),
  ...SLIDES.flatMap((s) => [s.title ?? '', s.body ?? '']),
  ...CHECKS.filter((c) => c.run).map((c) => c.label),
].join('\n');

describe('welcome copy', () => {
  // Prototype claims 0.1 cannot make: the verification service sees the passport details,
  // there is no face check, no trusted-contact recovery and no handles.
  it.each([
    /nothing leaves/i,
    /processed offline/i,
    /no signal/i,
    /never your name/i,
    /no document data is uploaded/i,
    /\bface\b/i,
    /people you trust/i,
    /@\w+/,
    /any handle/i,
  ])('makes no claim matching %s', (re) => {
    expect(allCopy).not.toMatch(re);
  });

  it('says the verification service sees the passport details', () => {
    expect(allCopy).toMatch(/verification service checks your passport details/);
  });

  it('shows the checks 0.1 does not run as not run', () => {
    expect(CHECKS.filter((c) => !c.run).map((c) => c.label)).toEqual(['Face match', 'Active authentication', 'Printed features']);
  });

  it('has the intro plus three slides, and five read chips', () => {
    expect(SLIDES.map((s) => s.key)).toEqual(['intro', 'read', 'check', 'verified']);
    expect(READ_CHIPS).toHaveLength(5);
    expect(BENEFITS).toHaveLength(6);
  });
});
