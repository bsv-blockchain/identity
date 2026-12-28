import { describe, expect, it } from 'vitest';
import { toQR } from 'toqr';
import { answerTrial, beginTrial, invite, makeTrialCard, newHelper, readCard, readInvitation } from './assistedTrial';

const now = 1800000000000;
describe('isolated assisted recovery trial', () => {
  it('recovers the same disposable key with either helper and rejects unrelated or reused responses', async () => {
    const helpers = [newHelper(), newHelper()];
    const ids = helpers.map(h => readInvitation(invite(h, now), now).helper);
    await expect(makeTrialCard(ids[0]!, ids[0]!)).rejects.toThrow();
    const file = await makeTrialCard(ids[0]!, ids[1]!);
    for (const index of [0, 1] as const) {
      const session = beginTrial(file, index, now);
      const raw = session.request;
      expect(raw).not.toContain(readCard(file).parts[index]);
      expect(toQR(raw).length).toBeGreaterThan(0);
      await expect(answerTrial(raw, helpers[1 - index]!, now)).rejects.toThrow();
      const reply = await answerTrial(raw, helpers[index]!, now);
      expect(toQR(reply).length).toBeGreaterThan(0);
      await expect(beginTrial(file, index, now).finish(reply, now)).rejects.toThrow();
      await expect(session.finish(reply, now)).resolves.toBe(true);
      await expect(session.finish(reply, now)).rejects.toThrow();
    }
  });

  it('rejects expired invitations, malformed cards and expired requests', async () => {
    const a = newHelper();
    const b = newHelper();
    const end = now + 300000;
    expect(() => readInvitation(invite(a, now), end)).toThrow();
    expect(() => readCard('ASSERT-IDENTITY-1/invalid')).toThrow();
    const file = await makeTrialCard(readInvitation(invite(a, now), now).helper, readInvitation(invite(b, now), now).helper);
    const { request, finish } = beginTrial(file, 0, now);
    const reply = await answerTrial(request, a, now);
    await expect(answerTrial(request, a, end)).rejects.toThrow();
    await expect(finish(reply, end)).rejects.toThrow();
  });
});
