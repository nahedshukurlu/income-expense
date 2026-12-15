import { shiftMonth } from './month';

/**
 * Month-based income and fixed expenses ("aylıq elementlər").
 *
 * A monthly item has no date: it covers whole months from `startMonth` to `endMonth`
 * (null = no end). Its amount for month M is the amount version with the latest
 * `effectiveFrom <= M`, unless an override for M replaces it (or skips M entirely).
 * Month keys are plain `YYYY-MM` strings, so they compare correctly as strings and
 * need no timezone logic.
 */

export interface MonthlyAmountVersion {
  effectiveFrom: string;
  amountMinor: number;
}

export interface MonthlyOverride {
  month: string;
  /** Replaces the amount for this month only; null = keep the version's amount. */
  amountMinor: number | null;
  /** The item doesn't count in this month at all. */
  isSkipped: boolean;
}

export interface MonthlyItemLike {
  startMonth: string;
  endMonth: string | null;
  amounts: readonly MonthlyAmountVersion[];
  overrides: readonly MonthlyOverride[];
}

/** Recurring = covers more than one month (no end, or ends after it starts). */
export function isRecurringItem(item: Pick<MonthlyItemLike, 'startMonth' | 'endMonth'>): boolean {
  return item.endMonth === null || item.endMonth > item.startMonth;
}

/** Is `month` inside the item's period (start ≤ month ≤ end)? Skips are not considered. */
export function isWithinPeriod(
  item: Pick<MonthlyItemLike, 'startMonth' | 'endMonth'>,
  month: string,
): boolean {
  return item.startMonth <= month && (item.endMonth === null || month <= item.endMonth);
}

/** Amount of the version in effect in `month` (latest effectiveFrom ≤ month); null if none. */
export function versionAmountFor(
  amounts: readonly MonthlyAmountVersion[],
  month: string,
): number | null {
  let best: MonthlyAmountVersion | null = null;
  for (const v of amounts) {
    if (v.effectiveFrom <= month && (!best || v.effectiveFrom > best.effectiveFrom)) best = v;
  }
  return best?.amountMinor ?? null;
}

export interface ResolvedMonth {
  /** Resolved amount for the month (override, else version). */
  amountMinor: number;
  /** An override changes the amount in this month. */
  isOverridden: boolean;
  /** The item is skipped in this month (doesn't count). */
  isSkipped: boolean;
  /** Counts in the month's totals: within the period and not skipped. */
  counts: boolean;
}

/**
 * How an item looks in `month`, or null when the month is outside its period.
 * Skipped months are still returned (`isSkipped: true`, `counts: false`) so they can be
 * shown and restored.
 */
export function resolveMonthlyItem(item: MonthlyItemLike, month: string): ResolvedMonth | null {
  if (!isWithinPeriod(item, month)) return null;
  const override = item.overrides.find((o) => o.month === month);
  const base = versionAmountFor(item.amounts, month) ?? 0;
  const isOverridden = override?.amountMinor != null;
  const isSkipped = override?.isSkipped ?? false;
  return {
    amountMinor: isOverridden ? override!.amountMinor! : base,
    isOverridden,
    isSkipped,
    counts: !isSkipped,
  };
}

/** Amount the item counts with in `month` (0 when it doesn't apply or is skipped). */
export function monthlyAmountFor(item: MonthlyItemLike, month: string): number {
  const r = resolveMonthlyItem(item, month);
  return r?.counts ? r.amountMinor : 0;
}

/**
 * New `endMonth` when the item is stopped "from `month` on" (it no longer applies in
 * `month`): the previous month, never later than an existing end. Returns null when that
 * would end before the item starts — the item should be deleted instead.
 */
export function endMonthWhenStopped(
  item: Pick<MonthlyItemLike, 'startMonth' | 'endMonth'>,
  month: string,
): string | null {
  const end = shiftMonth(month, -1);
  if (end < item.startMonth) return null;
  return item.endMonth !== null && item.endMonth < end ? item.endMonth : end;
}

/** Months from `first` to `last` inclusive (empty when first > last). */
export function monthsBetween(first: string, last: string): string[] {
  const out: string[] = [];
  for (let m = first; m <= last; m = shiftMonth(m, 1)) out.push(m);
  return out;
}
