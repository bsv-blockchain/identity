import { describe, expect, it } from 'vitest';
import { shortSerial } from './display';

describe('shortSerial', () => {
  it('keeps short serials and trims long ones', () => {
    expect(shortSerial('abc')).toBe('abc');
    expect(shortSerial('0123456789abcdefghij')).toBe('01234567…ghij');
  });
});
