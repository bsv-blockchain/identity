import { describe, expect, it } from 'vitest';
import { failureHelp, holdTips, type ReaderCode } from './chipHelp';

const CODES: ReaderCode[] = ['INVALID_BAC_KEY', 'INVALID_MRZ_KEY', 'TAG_LOST', 'TIMEOUT', 'USER_CANCELED', 'NFC_DISABLED', 'NFC_UNSUPPORTED', 'BUSY', 'INVALID_CHALLENGE', 'PA_FAILED', 'READ_FAILED'];

describe('chip help copy', () => {
  it('never says "tap": the phone is held near the passport, not tapped on it', () => {
    for (const os of ['ios', 'android']) {
      for (const t of holdTips(os)) expect(t.toLowerCase()).not.toMatch(/\btap/);
      for (const c of CODES) expect((failureHelp(c, os) ?? '').toLowerCase()).not.toMatch(/\btap/);
    }
  });

  it('names NFC only where Android shows it as a setting (iPhones have no NFC switch)', () => {
    for (const t of holdTips('ios')) expect(t).not.toMatch(/NFC/);
    for (const c of CODES.filter((c) => c !== 'NFC_DISABLED')) expect(failureHelp(c, 'ios') ?? '').not.toMatch(/NFC/);
  });

  it('gives each platform the reader position it has', () => {
    expect(holdTips('ios').join(' ')).toMatch(/top of your iPhone/);
    expect(holdTips('android').join(' ')).toMatch(/back of your phone/);
  });
});
