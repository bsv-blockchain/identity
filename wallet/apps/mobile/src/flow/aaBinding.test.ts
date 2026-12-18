import { AA_CHALLENGE_SCHEME, aaChallenge } from 'identity-core';
import { describe, expect, it } from 'vitest';
import { aaBindingNow } from './aaBinding';

const KEY = '02' + 'ab'.repeat(32);
const NOW = new Date('2026-12-18T10:15:00.000Z');

describe('aaBindingNow', () => {
  it("binds the challenge to the wallet's identity key and the time of the read", async () => {
    const binding = await aaBindingNow(async () => KEY, NOW);
    expect(binding).toEqual({ scheme: AA_CHALLENGE_SCHEME, identityKey: KEY, timestamp: '2026-12-18T10:15:00.000Z' });
    expect(aaChallenge(binding!)).toMatch(/^[0-9a-f]{16}$/);
  });

  it('gives no binding when the key cannot be read, so the read still goes ahead with a random challenge', async () => {
    expect(
      await aaBindingNow(async () => {
        throw new Error('locked');
      }, NOW)
    ).toBeNull();
  });

  it('gives no binding for a key it cannot derive a challenge from', async () => {
    expect(await aaBindingNow(async () => 'not-a-key', NOW)).toBeNull();
  });
});
