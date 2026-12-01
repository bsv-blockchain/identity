import { describe, expect, it } from 'vitest';
import { oklchToHex } from './oklch';
import { dark, light } from './tokens';

// Each token carries its oklch source in a trailing comment; re-derive from the file to catch drift.
import { readFileSync } from 'node:fs';

describe('tokens', () => {
  it('every hex matches its oklch comment', () => {
    const src = readFileSync(new URL('./tokens.ts', import.meta.url), 'utf8');
    const rows = [...src.matchAll(/'(#[0-9a-f]{6,8})',\s*\/\/\s*(oklch\([^)]*\))/g)];
    expect(rows.length).toBe(16);
    for (const [, hex, ok] of rows) expect(oklchToHex(ok!)).toBe(hex);
  });
  it('does not export tertiary', () => {
    expect('tertiary' in light || 'tertiary' in dark).toBe(false);
  });
});
