import { describe, expect, it } from 'vitest';
import { digits, encode, expired, lifetime, practiceDetail, removePracticeHelper, readReply, readRequest, type Practice, type Request } from './practice';

const now = 1_800_000_000_000;
const invite: Request = { action: 'invite', check: digits(1), card: digits(2), until: now + lifetime };
const practice: Request = { ...invite, action: 'practice' };
const empty: Practice = { helping: [] };
const owner = { ...empty, mine: { card: invite.card, helpers: [digits(3)] } };
const helper = { helping: [{ card: invite.card, id: digits(3) }] };

describe('disposable recovery rehearsal', () => {
  it('lets a second phone join once, and either phone help independently', () => {
    expect(readRequest(encode(invite), empty, now)).toEqual(invite);
    const two = { ...empty, mine: { card: invite.card, helpers: [digits(3), digits(4)] } };
    expect(readReply(encode(invite, digits(4)), invite, owner, now)).toEqual({ next: two });
    for (const id of two.mine.helpers) {
      expect(readReply(encode(practice, id), practice, two, now)).toEqual({ next: { ...two, mine: { ...two.mine, last: now, practiced: { [id]: now } } } });
    }
    expect(typeof readReply(encode(invite, digits(3)), invite, owner, now)).toBe('string');
    expect(typeof readReply(encode(invite, digits(5)), invite, two, now)).toBe('string');
  });

  it('tracks practice separately, prompts after a year and forgets a removed helper’s date', () => {
    const [a, b] = [digits(3), digits(4)];
    const mine = { card: invite.card, helpers: [a, b], last: now, practiced: { [a]: now } };
    expect(practiceDetail(undefined, now)).toMatch(/No practice/);
    expect(practiceDetail(now, now)).toMatch(/^Practiced/);
    expect(practiceDetail(now, now + 367 * 86400000)).toMatch(/Practice again/);
    expect(removePracticeHelper(mine, a)).toEqual({ card: invite.card, helpers: [b], practiced: {}, last: undefined });
  });

  it('requires an invitation on the helper and leaves replacement phones unchanged', () => {
    expect(readRequest(encode(practice), helper, now)).toEqual(practice);
    expect(typeof readRequest(encode(practice), empty, now)).toBe('string');
    expect(typeof readRequest(encode(invite), owner, now)).toBe('string');
    expect(readReply(encode(practice, digits(3)), practice, empty, now)).toEqual({ next: empty });
  });

  it('keeps a live request open after scanning an old reply, but stops when the request itself expires', () => {
    const stale = encode({ ...practice, until: now }, digits(3));
    expect(readReply(stale, practice, owner, now)).toMatch(/reply expired/);
    expect(readReply('irrelevant', practice, owner, practice.until)).toBe(expired);
  });

  it('rejects malformed, reversed, stale, future and mismatched codes', () => {
    for (const raw of [
      '',
      'https://example.org',
      encode(invite) + '/extra',
      encode(invite, digits(4)),
      encode({ ...invite, until: now + lifetime * 2 }),
    ]) {
      expect(typeof readRequest(raw, empty, now)).toBe('string');
    }
    const reply = encode(practice, digits(3));
    expect(typeof readReply(reply, practice, owner, invite.until)).toBe('string');
    for (const raw of [
      encode(practice),
      encode(invite, digits(3)),
      encode(practice, digits(7)),
      encode({ ...practice, check: digits(9) }, digits(3)),
      encode({ ...practice, card: digits(7) }, digits(3)),
    ]) {
      expect(typeof readReply(raw, practice, owner, now)).toBe('string');
    }
  });
});
