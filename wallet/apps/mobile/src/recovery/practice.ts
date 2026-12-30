// Disposable, public exercise data only. Codes correlate live screens. They are
// neither credentials nor authenticated messages and must never unlock a wallet.
export type Practice = {
  mine?: { card: string; helpers: string[]; last?: number; practiced?: Record<string, number> };
  helping: { card: string; id: string }[];
};
export type Request = { action: 'invite' | 'practice'; card: string; check: string; until: number };
export const lifetime = 5 * 60_000;
export const digits = (n: number) => String(n % 100_000_000).padStart(8, '0');
export const format = (number: string) => number.slice(0, 4) + '  ' + number.slice(4);
export const expired = 'This request expired. Start again with a new code.';

export function encode(request: Request, reply?: string): string {
  const { action, card, check, until } = request;
  return ['ASSERT-PRACTICE', '1', action, card, check, until, reply ?? 'ask'].join('/');
}

function parse(raw: string, now: number) {
  const match = /^ASSERT-PRACTICE\/1\/(invite|practice)\/(\d{8})\/(\d{8})\/(\d{13})\/(ask|\d{8})$/.exec(raw);
  if (!match) return 'Scan an Assert practice code from the other phone.';
  const [, action, card, check, end, reply] = match;
  const until = Number(end);
  if (until <= now) return expired;
  if (until > now + lifetime + 30_000) return 'Check the time on both phones and try again.';
  return { request: { action: action as Request['action'], card, check, until }, reply };
}

export function readRequest(raw: string, data: Practice, now: number): Request | string {
  const parsed = parse(raw, now);
  if (typeof parsed === 'string') return parsed;
  if (parsed.reply !== 'ask') return 'Ask them to show their request, then scan it here.';
  const { request } = parsed;
  if (data.mine?.card === request.card) return 'Use another phone to help with your own card.';
  if (request.action === 'practice' && !data.helping.some((h) => h.card === request.card)) {
    return 'No matching invitation on this phone. Check the sample card or ask the other helper.';
  }
  return request;
}

export function readReply(raw: string, request: Request, data: Practice, now: number): string | { next: Practice } {
  if (request.until <= now) return expired;
  const parsed = parse(raw, now);
  if (parsed === expired) return 'That reply expired. Scan the reply to your current request.';
  if (typeof parsed === 'string') return parsed;
  if (parsed.reply === 'ask' || encode(parsed.request) !== encode(request))
    return 'That reply is for a different request. Check both phones.';
  const { mine } = data;
  // A blank replacement phone has no saved plan. A rehearsal there never
  // creates or replaces one. The helper checks its own local invitation.
  if (request.action === 'practice') {
    if (mine?.card !== request.card) return { next: data };
    if (!mine.helpers.includes(parsed.reply)) return 'This helper isn’t paired with this card.';
    return { next: { ...data, mine: { ...mine, last: now, practiced: { ...mine.practiced, [parsed.reply]: now } } } };
  }
  if (!mine || mine.card !== request.card || mine.helpers.length >= 2) return 'Start a new invitation from your practice plan.';
  if (mine.helpers.includes(parsed.reply)) return 'This phone is already paired. Choose someone else for your second contact.';
  return { next: { ...data, mine: { ...mine, helpers: [...mine.helpers, parsed.reply] } } };
}

// Older plans recorded one date for the whole plan. Never attribute it to a specific helper.
export function practiceDetail(last: number | undefined, now: number) {
  if (!last || !Number.isFinite(last) || last > now) return 'No practice recorded with this contact';
  const date = new Date(last);
  const due = new Date(last);
  due.setFullYear(date.getFullYear() + 1);
  const prefix = due.getTime() <= now ? 'Practice again · Last tried ' : 'Practiced ';
  return prefix + date.toLocaleDateString();
}

export function removePracticeHelper(mine: NonNullable<Practice['mine']>, id: string) {
  const practiced = { ...mine.practiced };
  delete practiced[id];
  const helpers = mine.helpers.filter(saved => saved !== id);
  return { card: mine.card, helpers, practiced, last: Math.max(0, ...helpers.map(h => practiced[h] ?? 0)) || undefined };
}
