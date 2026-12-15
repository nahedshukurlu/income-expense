import { TZDate } from '@date-fns/tz';
import { format } from 'date-fns';
import { dayKeyOf, parseMonthKey, shiftMonth, todayKey } from '@expense/shared';
import { getLocaleFormat, getT } from './i18n';

// Formatting follows the language on screen (see lib/i18n).
const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase(getLocaleFormat().tag) + s.slice(1);
/** Month/weekday names in lower case mid-sentence where the language does that (az, ru). */
const midSentence = (s: string) => {
  const f = getLocaleFormat();
  return f.lowercaseNames ? s.toLocaleLowerCase(f.tag) : s;
};
const locale = () => getLocaleFormat().dateFns;

/** "2026-12" → "Dekabr 2026" */
export function monthLabel(month: string): string {
  const { year, month: m } = parseMonthKey(month);
  return capitalize(format(new Date(year, m - 1, 1), 'LLLL yyyy', { locale: locale() }));
}

/** "2026-12" → "Dek" (short, for chart axes) */
export function monthShortLabel(month: string): string {
  const { year, month: m } = parseMonthKey(month);
  return capitalize(format(new Date(year, m - 1, 1), 'LLL', { locale: locale() }).replace('.', ''));
}

/** Day group heading: "Bu gün", "Dünən", otherwise "8 dekabr, bazar ertəsi". */
export function dayLabel(dateKey: string, timeZone: string, now: Date = new Date()): string {
  const t = getT();
  const today = todayKey(timeZone, now);
  if (dateKey === today) return t.home.today;
  const yesterday = dayKeyOf(new Date(now.getTime() - 24 * 3600 * 1000), timeZone);
  if (dateKey === yesterday) return t.home.yesterday;
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  const sameYear = dateKey.slice(0, 4) === today.slice(0, 4);
  const [thisYear, otherYear] = getLocaleFormat().dayHeading;
  return midSentence(format(date, sameYear ? thisYear : otherYear, { locale: locale() }));
}

/**
 * Value of the expense form's date field: "Bu gün, 10 dekabr", "Dünən, 9 dekabr",
 * "5 noyabr", or "5 noyabr 2025" (the year only when it isn't the current year).
 */
export function dateFieldLabel(dateKey: string, timeZone: string, now: Date = new Date()): string {
  const t = getT();
  const today = todayKey(timeZone, now);
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  const sameYear = dateKey.slice(0, 4) === today.slice(0, 4);
  const [thisYear, otherYear] = getLocaleFormat().dateField;
  const text = midSentence(
    format(new Date(y, m - 1, d), sameYear ? thisYear : otherYear, { locale: locale() }),
  );
  if (dateKey === today) return t.transaction.todayWithDate(text);
  if (dateKey === yesterdayKey(timeZone, now)) return t.transaction.yesterdayWithDate(text);
  return text;
}

/** A date key as a calendar day in `timeZone` (noon, so it can't slip to a neighbouring day). */
export function dateKeyToZonedDate(dateKey: string, timeZone: string): TZDate {
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  return new TZDate(y, m - 1, d, 12, 0, 0, timeZone);
}

/** "14:05" in the user's timezone. */
export function timeLabel(iso: string, timeZone: string): string {
  return format(new TZDate(new Date(iso).getTime(), timeZone), 'HH:mm');
}

/** Day number of a date key ("2026-12-05" → "5"). */
export const dayOfMonth = (dateKey: string) => String(Number(dateKey.slice(8, 10)));

/** Yesterday's date key in `timeZone`. */
export function yesterdayKey(timeZone: string, now: Date = new Date()): string {
  return dayKeyOf(new Date(now.getTime() - 24 * 3600 * 1000), timeZone);
}

export { shiftMonth };

/** Month names in the nominative case, January first: ["Yanvar", …]. */
export function monthNames(): string[] {
  return Array.from({ length: 12 }, (_, i) =>
    capitalize(format(new Date(2026, i, 1), 'LLLL', { locale: locale() })),
  );
}
