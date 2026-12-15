import { currentMonthKey, daysInMonth, monthDiff } from './month';
import { TZDate } from '@date-fns/tz';

/**
 * Days that count towards the daily average of `month`:
 *  - past month    → every day of the month
 *  - current month → days elapsed so far, including today
 *  - future month  → 0
 */
export function daysElapsedInMonth(
  month: string,
  timeZone: string,
  now: Date = new Date(),
): number {
  const current = currentMonthKey(timeZone, now);
  const diff = monthDiff(month, current); // > 0: month is in the past
  if (diff > 0) return daysInMonth(month);
  if (diff < 0) return 0;
  return new TZDate(now.getTime(), timeZone).getDate();
}

/** Average spend per day in minor units, rounded to the nearest qəpik. */
export function computeDailyAverage(
  totalMinor: number,
  month: string,
  timeZone: string,
  now: Date = new Date(),
): number {
  const days = daysElapsedInMonth(month, timeZone, now);
  return days === 0 ? 0 : Math.round(totalMinor / days);
}

/**
 * Change vs. the previous month in percent, rounded to 1 decimal.
 * `null` when the previous month had no spending (change is undefined).
 */
export function computeChangePercent(
  totalMinor: number,
  previousTotalMinor: number,
): number | null {
  if (previousTotalMinor === 0) return null;
  return roundTo1(((totalMinor - previousTotalMinor) / previousTotalMinor) * 100);
}

/** `part` as a share of `total` in percent, rounded to 1 decimal (0 when total is 0). */
export function computePercent(partMinor: number, totalMinor: number): number {
  if (totalMinor === 0) return 0;
  return roundTo1((partMinor / totalMinor) * 100);
}

function roundTo1(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Savings of a month: income − expenses (negative = deficit). */
export function computeNet(incomeMinor: number, expenseMinor: number): number {
  return incomeMinor - expenseMinor;
}

/**
 * Share of income that was saved, in percent with 1 decimal.
 * `null` when there was no income (the rate is undefined); negative for a deficit.
 */
export function computeSavingsRate(netMinor: number, incomeMinor: number): number | null {
  if (incomeMinor === 0) return null;
  return roundTo1((netMinor / incomeMinor) * 100);
}

/**
 * Whether an expense counts as essential ("Əsas xərc"): the transaction's own override
 * when set, otherwise its category's value. (Same rule as the SQL
 * `COALESCE(t."isEssential", c."isEssential")` used by the stats queries.)
 */
export function effectiveIsEssential(
  override: boolean | null | undefined,
  categoryIsEssential: boolean,
): boolean {
  return override ?? categoryIsEssential;
}

/** Money left for everything else once essential expenses are paid: income − essential. */
export function computeRemainingAfterEssential(
  incomeMinor: number,
  essentialMinor: number,
): number {
  return incomeMinor - essentialMinor;
}
