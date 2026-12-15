import { TZDate } from '@date-fns/tz';
import { BACKDATED_EXPENSE_HOUR } from './constants';

/** A calendar month in the user's timezone, formatted `YYYY-MM`. */
export type MonthKey = `${number}-${number}`;
/** A calendar day in the user's timezone, formatted `YYYY-MM-DD`. */
export type DateKey = string;

export const MONTH_KEY_REGEX = /^(\d{4})-(0[1-9]|1[0-2])$/;
export const DATE_KEY_REGEX = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** A time of day in the user's timezone, `HH:mm` (24-hour). */
export const TIME_KEY_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isMonthKey(value: string): value is MonthKey {
  return MONTH_KEY_REGEX.test(value);
}

export function parseMonthKey(key: string): { year: number; month: number } {
  const m = MONTH_KEY_REGEX.exec(key);
  if (!m) throw new RangeError(`Invalid month key: ${key}`);
  return { year: Number(m[1]), month: Number(m[2]) };
}

export function toMonthKey(year: number, month: number): MonthKey {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}` as MonthKey;
}

/** The month an instant falls into, as seen on a wall clock in `timeZone`. */
export function monthKeyOf(instant: Date, timeZone: string): MonthKey {
  const local = new TZDate(instant.getTime(), timeZone);
  return toMonthKey(local.getFullYear(), local.getMonth() + 1);
}

/** The calendar day (`YYYY-MM-DD`) an instant falls into in `timeZone`. */
export function dayKeyOf(instant: Date, timeZone: string): DateKey {
  const local = new TZDate(instant.getTime(), timeZone);
  return `${monthKeyOf(instant, timeZone)}-${String(local.getDate()).padStart(2, '0')}`;
}

/** Adds `delta` months to a month key: shiftMonth('2026-12', 1) → '2027-01'. */
export function shiftMonth(key: string, delta: number): MonthKey {
  const { year, month } = parseMonthKey(key);
  const index = year * 12 + (month - 1) + delta;
  return toMonthKey(Math.floor(index / 12), (index % 12) + 1);
}

/** Number of months from `from` to `to` (to - from). */
export function monthDiff(from: string, to: string): number {
  const a = parseMonthKey(from);
  const b = parseMonthKey(to);
  return b.year * 12 + b.month - (a.year * 12 + a.month);
}

/**
 * UTC instants bounding a month in `timeZone`: [start, end).
 * Use as `spentAt >= start AND spentAt < end`.
 */
export function monthRange(key: string, timeZone: string): { start: Date; end: Date } {
  const { year, month } = parseMonthKey(key);
  const next = parseMonthKey(shiftMonth(key, 1));
  const start = new TZDate(year, month - 1, 1, 0, 0, 0, 0, timeZone);
  const end = new TZDate(next.year, next.month - 1, 1, 0, 0, 0, 0, timeZone);
  return { start: new Date(start.getTime()), end: new Date(end.getTime()) };
}

export function daysInMonth(key: string): number {
  const { year, month } = parseMonthKey(key);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function currentMonthKey(timeZone: string, now: Date = new Date()): MonthKey {
  return monthKeyOf(now, timeZone);
}

/** Lists every day of a month as `YYYY-MM-DD`. */
export function monthDays(key: string): DateKey[] {
  return Array.from(
    { length: daysInMonth(key) },
    (_, i) => `${key}-${String(i + 1).padStart(2, '0')}`,
  );
}

export function isDateKey(value: string): boolean {
  const m = DATE_KEY_REGEX.exec(value);
  if (!m) return false;
  return Number(m[3]) <= daysInMonth(`${m[1]}-${m[2]}`);
}

export function todayKey(timeZone: string, now: Date = new Date()): DateKey {
  return dayKeyOf(now, timeZone);
}

export const isTimeKey = (value: string): boolean => TIME_KEY_REGEX.test(value);

/** "HH:mm" of an instant in `timeZone`. */
export function timeKeyOf(date: Date, timeZone: string): string {
  const z = new TZDate(date.getTime(), timeZone);
  return `${String(z.getHours()).padStart(2, '0')}:${String(z.getMinutes()).padStart(2, '0')}`;
}

/**
 * Converts the date (and optional time) picked in the expense form into the stored
 * `spentAt` instant, in the user's timezone:
 *  - a time was chosen → that time on that day;
 *  - no time, today → the current moment;
 *  - no time, any other day → 00:00 on that day.
 * A chosen time may lie in the future (today, later than now): callers reject that.
 */
export function resolveSpentAt(
  dateKey: DateKey,
  timeZone: string,
  now: Date = new Date(),
  time?: string | null,
): Date {
  if (!isDateKey(dateKey)) throw new RangeError(`Invalid date key: ${dateKey}`);
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  if (time) {
    const t = TIME_KEY_REGEX.exec(time);
    if (!t) throw new RangeError(`Invalid time: ${time}`);
    return new Date(new TZDate(y, m - 1, d, Number(t[1]), Number(t[2]), 0, 0, timeZone).getTime());
  }
  if (dateKey === todayKey(timeZone, now)) return new Date(now.getTime());
  return new Date(new TZDate(y, m - 1, d, BACKDATED_EXPENSE_HOUR, 0, 0, 0, timeZone).getTime());
}
