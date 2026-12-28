import { PrivateKey } from '@bsv/sdk';
import { toQR } from 'toqr';
import { describe, expect, it } from 'vitest';
import { pilotCard, readPilot, askHelper, helpPilot, readInvite, invitePilot } from './assistedPilot';
import { readCard } from './assistedTrial';
const now = 1800000000000;
const key = () => {
  const k = PrivateKey.fromRandom();
  return { secret: k.toHex().padStart(64, '0'), pub: k.toPublicKey().toString() };
};
describe('test wallet pilot', () => {
  it('recovers the exact key with either protected helper and the file, with one-use replies', async () => {
    const owner = key();
    const helpers = [key(), key()] as const;
    const file = await pilotCard(owner.secret, helpers[0].pub, helpers[1].pub);
    expect(() => readCard(file)).toThrow();
    expect(file).not.toContain(owner.secret);
    for (const index of [0, 1] as const) {
      const session = askHelper(file, index, now);
      expect(session.request).not.toContain(readPilot(file).sealed.c);
      expect(toQR(session.request).length).toBeGreaterThan(0);
      await expect(helpPilot(session.request, key().secret, now)).rejects.toThrow();
      const reply = await helpPilot(session.request, helpers[index].secret, now);
      expect(toQR(reply).length).toBeGreaterThan(0);
      await expect(askHelper(file, index, now).recover(reply, now)).rejects.toThrow();
      await expect(session.recover(reply, now)).resolves.toBe(owner.secret);
      await expect(session.recover(reply, now)).rejects.toThrow();
    }
  });
  it('rejects duplicate helpers, expired scans and altered targets', async () => {
    const a = key(), b = key();
    await expect(pilotCard(key().secret, a.pub, a.pub)).rejects.toThrow();
    expect(() => readInvite(invitePilot(a.pub, now), now + 300000)).toThrow();
    const card = await pilotCard(key().secret, a.pub, b.pub);
    const session = askHelper(card.replace(readPilot(card).wallet, key().pub), 0, now);
    await expect(helpPilot(session.request, a.secret, session.until)).rejects.toThrow();
    const reply = await helpPilot(session.request, a.secret, now);
    await expect(session.recover(reply, session.until)).rejects.toThrow();
    await expect(session.recover(reply, now)).rejects.toThrow();
  });
});
