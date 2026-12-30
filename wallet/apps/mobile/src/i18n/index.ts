import { en } from './en';
export { signInHelp } from './en';

export const messages: typeof en = en;
export function searchHelp(query: string) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/);
  return messages.topics.filter(topic => {
    const text = topic.join(' ').toLocaleLowerCase();
    return words.every(word => text.includes(word));
  });
}

/** Passport dates are calendar days, never instants in the user's time zone. */
export function localDay(iso: string, fallback: string | null, locale?: string) {
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(iso + 'T00:00:00Z'));
  } catch { return fallback; }
}
