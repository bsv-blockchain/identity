import { describe, expect, it } from 'vitest';
import { compareCode, comparisonCode, COMPARISON_MS } from './comparison';

describe('offline wallet comparison', () => {
  const now = 1_800_000_000_000;
  const identity = '02' + 'a'.repeat(64);
  const code = comparisonCode(identity, 'test', now);

  it('randomizes codes and checks every identity character', () => {
    expect(code).not.toContain(identity);
    expect(comparisonCode(identity, 'test', now)).not.toBe(code);
    expect(compareCode(code, identity, 'test', now)).toBe('match');
    expect(compareCode(code, identity.slice(0, 30) + 'b' + identity.slice(31), 'test', now)).toBe('different');
    expect(compareCode(code, identity, 'main', now)).toBe('network');
  });

  it('rejects stale, future, unrelated and malformed values', () => {
    expect(compareCode(code, identity, 'test', now + COMPARISON_MS)).toBe('expired');
    expect(compareCode(code, identity, 'test', now - 1)).toBe('expired');
    for (const raw of ['assert://restore', 'practice', code + 'x', code + '\n']) {
      expect(compareCode(raw, identity, 'test', now)).toBe('invalid');
    }
  });
});
