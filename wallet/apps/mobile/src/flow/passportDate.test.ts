import { expect, it } from 'vitest';
import { formatPassportDate, validPassportDate } from './passportDate';

it('inserts date separators only when the next field has digits', () => {
  expect(formatPassportDate('1990')).toBe('1990');
  expect(formatPassportDate('1990-0')).toBe('1990-0');
  expect(formatPassportDate('19901231')).toBe('1990-12-31');
  expect(formatPassportDate('1990-12-')).toBe('1990-12');
});

it('rejects partial dates and impossible calendar days', () => {
  expect(validPassportDate('2024-02-29')).toBe(true);
  for (const date of ['2025-02-29', '2024-04-31', '2020-13-01', '2000-02', '']) {
    expect(validPassportDate(date)).toBe(false);
  }
});
