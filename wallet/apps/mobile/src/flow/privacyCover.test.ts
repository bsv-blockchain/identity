import { describe, expect, it } from 'vitest';
import { isSensitiveScreen, shouldCover } from './privacyCover';

describe('shouldCover (app switcher snapshot)', () => {
  it.each(['inactive', 'background'])('covers a flow screen while %s', state => {
    expect(shouldCover(state, ['(main)', 'flow', 'chip'])).toBe(true);
  });

  it('does not cover an active flow screen', () => {
    expect(shouldCover('active', ['(main)', 'flow', 'chip'])).toBe(false);
  });

  it('covers the recovery phrase screen while not active', () => {
    expect(shouldCover('background', ['(main)', 'recovery-phrase'])).toBe(true);
    expect(shouldCover('active', ['(main)', 'recovery-phrase'])).toBe(false);
  });

  it('does not cover screens outside the flow', () => {
    expect(shouldCover('background', ['(main)'])).toBe(false);
    expect(shouldCover('background', ['(main)', '(tabs)', 'settings'])).toBe(false);
    expect(shouldCover('background', ['(main)', 'certificate', '[serial]'])).toBe(false);
  });

  it.each(['backup', 'confirm-backup', 'restore'])('covers the onboarding phrase screen %s while not active', screen => {
    expect(shouldCover('inactive', ['(onboarding)', screen])).toBe(true);
    expect(shouldCover('active', ['(onboarding)', screen])).toBe(false);
  });

  it('does not cover the other onboarding screens', () => {
    expect(shouldCover('background', ['(onboarding)', 'welcome'])).toBe(false);
  });
});

describe('isSensitiveScreen (Android FLAG_SECURE)', () => {
  it.each([
    ['(main)', 'flow', 'chip'],
    ['(main)', 'recovery-phrase'],
    ['(main)', 'check-backup'],
    ['(main)', 'move-wallet'],
    ['(onboarding)', 'exposed'],
    ['(onboarding)', 'restore-file'],
    ['(onboarding)', 'assisted-pilot'],
    ['(onboarding)', 'backup'],
    ['(onboarding)', 'confirm-backup'],
    ['(onboarding)', 'restore'],
  ])('blocks capture on %s/%s while active', (...segments) => {
    expect(isSensitiveScreen(segments)).toBe(true);
  });

  it('allows capture elsewhere', () => {
    expect(isSensitiveScreen(['(main)', '(tabs)', 'settings'])).toBe(false);
    expect(isSensitiveScreen(['(onboarding)', 'welcome'])).toBe(false);
  });
});
