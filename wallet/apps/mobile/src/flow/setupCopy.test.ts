import { describe, expect, it } from 'vitest';
import { costInfo, delayInfo, setupCopy } from './setupCopy';

describe('setup explanations', () => {
  it('explains who covers setup without technical payment language', () => {
    const text = JSON.stringify({ costInfo, delayInfo, setupCopy });
    expect(text).not.toMatch(/bitcoin|satoshis?|\bbsv\b|sponsor|blockchain|transaction|remittance/i);
    expect(costInfo.body).toContain('verification service must cover');
    expect(costInfo.body).toContain('won’t use your own money');
    expect(costInfo.body).toContain('no access to your wallet');
  });

  it('distinguishes a status check from sending a passport again', () => {
    expect(delayInfo.body).toContain('without sending your passport');
    expect(setupCopy.manual.body).toContain('needs your passport details again');
    expect(setupCopy.expired.body).toContain('check your passport again');
  });
});
