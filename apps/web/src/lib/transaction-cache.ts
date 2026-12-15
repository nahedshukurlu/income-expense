import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';
import {
  computeChangePercent,
  computeDailyAverage,
  computePercent,
  computeSavingsRate,
  dayKeyOf,
  effectiveIsEssential,
  monthKeyOf,
  resolveSpentAt,
  shiftMonth,
  type Category,
  type CategoryBreakdown,
  type MonthStats,
  type MonthSummary,
  type Transaction,
  type TransactionPage,
  type UpdateTransactionBody,
} from '@expense/shared';
import { qk, type EssentialFilter, type TransactionsFilter } from './queries';

/**
 * Pure helpers that patch TanStack Query caches for optimistic updates.
 * Every change is expressed as (before, after): create = (null, t), delete = (t, null).
 * Transactions are day-level expenses; monthly items invalidate instead (see
 * monthly-mutations).
 */

/**
 * The `time` to send for the expense form. For an earlier day: the chosen time, or 00:00
 * when the field is empty. Sent when creating, and when editing only if the day or the
 * time differs from the expense's own (otherwise the stored time is kept as it is).
 * Today has no time field: the server uses the current time.
 */
export function timeForBody(
  values: { date: string; time: string },
  original: { date: string; time: string } | null,
  today: string,
): { time?: string } {
  if (values.date >= today) return {};
  const changed = !original || values.date !== original.date || values.time !== original.time;
  return changed ? { time: values.time || '00:00' } : {};
}

/**
 * The transaction as it will look after a PATCH (mirrors the API): a chosen time is set on
 * the (new or current) day; without one, an unchanged day keeps the original time and a
 * different day gets now (today) or 00:00 (an earlier day).
 */
export function applyUpdateBody(
  before: Transaction,
  body: UpdateTransactionBody,
  timeZone: string,
  now: Date = new Date(),
): Transaction {
  const currentDay = dayKeyOf(new Date(before.spentAt), timeZone);
  const day = body.date ?? currentDay;
  const keepTime = body.time === undefined && day === currentDay;
  return {
    ...before,
    amountMinor: body.amountMinor ?? before.amountMinor,
    categoryId: body.categoryId ?? before.categoryId,
    description:
      body.description === undefined ? before.description : body.description?.trim() || null,
    isEssential: body.isEssential === undefined ? before.isEssential : body.isEssential,
    spentAt: keepTime
      ? before.spentAt
      : resolveSpentAt(day, timeZone, now, body.time).toISOString(),
    updatedAt: now.toISOString(),
  };
}

/** Effective "Əsas xərc" flag of a day-level expense. */
export function isEssentialTx(t: Transaction, categories: Map<string, Category>): boolean {
  return effectiveIsEssential(t.isEssential, categories.get(t.categoryId)?.isEssential ?? false);
}

/** Does an expense pass the essential filter? */
function passesEssential(
  t: Transaction,
  filter: EssentialFilter,
  categories: Map<string, Category>,
): boolean {
  if (filter === 'all') return true;
  return isEssentialTx(t, categories) === (filter === 'essential');
}

export type TransactionsData = InfiniteData<TransactionPage, string | null>;

const newestFirst = (a: Transaction, b: Transaction) =>
  b.spentAt.localeCompare(a.spentAt) || b.id.localeCompare(a.id);

export function removeFromPages(data: TransactionsData, id: string): TransactionsData {
  return {
    ...data,
    pages: data.pages.map((p) => ({ ...p, items: p.items.filter((t) => t.id !== id) })),
  };
}

/** Inserts into the page where it belongs by (spentAt, id) desc; skips it if it's beyond the loaded pages. */
export function insertIntoPages(data: TransactionsData, t: Transaction): TransactionsData {
  const pages = data.pages.map((p) => ({ ...p, items: [...p.items] }));
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i]!;
    const last = page.items.at(-1);
    const isLastLoaded = i === pages.length - 1;
    if (!last || newestFirst(t, last) <= 0 || (isLastLoaded && page.nextCursor === null)) {
      page.items.push(t);
      page.items.sort(newestFirst);
      return { ...data, pages };
    }
  }
  return data; // older than everything loaded; it will show up when the next page loads
}

function matches(
  t: Transaction,
  f: TransactionsFilter,
  timeZone: string,
  categories: Map<string, Category>,
) {
  return (
    monthKeyOf(new Date(t.spentAt), timeZone) === f.month &&
    (!f.categoryId || f.categoryId === t.categoryId) &&
    passesEssential(t, f.essential, categories)
  );
}

function patchLists(
  qc: QueryClient,
  timeZone: string,
  categories: Map<string, Category>,
  before: Transaction | null,
  after: Transaction | null,
) {
  for (const [key, data] of qc.getQueriesData<TransactionsData>({
    queryKey: qk.transactionsAll,
  })) {
    if (!data) continue;
    const filter = (key as readonly unknown[])[1] as TransactionsFilter;
    let next = before ? removeFromPages(data, before.id) : data;
    if (after && matches(after, filter, timeZone, categories)) next = insertIntoPages(next, after);
    qc.setQueryData(key, next);
  }
}

/** ±1 transaction in a category breakdown, with percents recomputed against the new total. */
function adjustBreakdown(
  list: CategoryBreakdown[],
  t: Transaction,
  sign: 1 | -1,
  categories: Map<string, Category>,
): CategoryBreakdown[] {
  const amount = sign * t.amountMinor;
  let next = list.map((c) =>
    c.categoryId === t.categoryId ? { ...c, total: c.total + amount, count: c.count + sign } : c,
  );
  if (sign > 0 && !next.some((c) => c.categoryId === t.categoryId)) {
    const cat = categories.get(t.categoryId);
    next.push({
      categoryId: t.categoryId,
      name: cat?.name ?? '—',
      avatar: cat?.avatar ?? '📦',
      color: cat?.color ?? '#64748B',
      isEssential: cat?.isEssential ?? false,
      total: amount,
      count: 1,
      percent: 0,
    });
  }
  next = next.filter((c) => c.count > 0);
  const total = next.reduce((s, c) => s + c.total, 0);
  return next
    .map((c) => ({ ...c, percent: computePercent(c.total, total) }))
    .sort((a, b) => b.total - a.total);
}

/**
 * Applies ±1 day-level expense to a cached MonthStats that was fetched with `filter`.
 * Net and the essential split always change; the expense figures only when the
 * expense passes the filter. (Monthly items are never patched here: their changes
 * refetch the stats.)
 */
export function adjustMonthStats(
  stats: MonthStats,
  t: Transaction,
  sign: 1 | -1,
  timeZone: string,
  categories: Map<string, Category>,
  filter: EssentialFilter = 'all',
  now: Date = new Date(),
): MonthStats {
  const amount = sign * t.amountMinor;
  const next = { ...stats };

  next.net -= amount;
  if (isEssentialTx(t, categories)) {
    next.essentialTotal += amount;
    next.remainingAfterEssential -= amount;
    next.essentialByCategory = adjustBreakdown(stats.essentialByCategory, t, sign, categories);
  } else {
    next.otherTotal += amount;
  }
  if (passesEssential(t, filter, categories)) {
    const day = dayKeyOf(new Date(t.spentAt), timeZone);
    next.expenseTotal += amount;
    next.dailyExpenseTotal += amount;
    next.expenseCount += sign;
    next.dailyAverage = computeDailyAverage(next.dailyExpenseTotal, stats.month, timeZone, now);
    next.expenseChangePercent = computeChangePercent(
      next.expenseTotal,
      stats.previousMonthExpenseTotal,
    );
    next.expenseByCategory = adjustBreakdown(stats.expenseByCategory, t, sign, categories);
    next.byDay = stats.byDay.map((d) => (d.date === day ? { ...d, total: d.total + amount } : d));
    next.topExpenses =
      sign > 0
        ? [...stats.topExpenses, t].sort((a, b) => b.amountMinor - a.amountMinor).slice(0, 5)
        : stats.topExpenses.filter((e) => e.id !== t.id);
  }
  next.savingsRate = computeSavingsRate(next.net, next.incomeTotal);
  return next;
}

function patchStats(
  qc: QueryClient,
  timeZone: string,
  categories: Map<string, Category>,
  t: Transaction,
  sign: 1 | -1,
) {
  const month = monthKeyOf(new Date(t.spentAt), timeZone);
  const amount = sign * t.amountMinor;

  // Every cached variant (essential filter) of this month and of the following month.
  for (const [key, stats] of qc.getQueriesData<MonthStats>({ queryKey: qk.monthStatsAll(month) })) {
    if (!stats) continue;
    const filter = ((key as readonly unknown[])[3] ?? 'all') as EssentialFilter;
    qc.setQueryData(key, adjustMonthStats(stats, t, sign, timeZone, categories, filter));
  }
  // The following month compares itself with this one.
  for (const [key, s] of qc.getQueriesData<MonthStats>({
    queryKey: qk.monthStatsAll(shiftMonth(month, 1)),
  })) {
    if (!s) continue;
    const filter = ((key as readonly unknown[])[3] ?? 'all') as EssentialFilter;
    const previousMonthExpenseTotal = passesEssential(t, filter, categories)
      ? s.previousMonthExpenseTotal + amount
      : s.previousMonthExpenseTotal;
    qc.setQueryData<MonthStats>(key, {
      ...s,
      previousMonthNet: s.previousMonthNet - amount,
      previousMonthExpenseTotal,
      expenseChangePercent: computeChangePercent(s.expenseTotal, previousMonthExpenseTotal),
    });
  }

  qc.setQueryData<MonthSummary[]>(qk.months, (list) => {
    if (!list) return list;
    // The archive lists every month up to the current one; a month outside the cached
    // range is picked up by the refetch after the mutation.
    return list.map((m) =>
      m.month === month
        ? {
            ...m,
            expenseTotal: m.expenseTotal + amount,
            net: m.net - amount,
            count: m.count + sign,
          }
        : m,
    );
  });
}

/** Optimistically applies a create (null→t), update (t→t') or delete (t→null) to every cache. */
export function applyTransactionChange(
  qc: QueryClient,
  timeZone: string,
  categories: Map<string, Category>,
  before: Transaction | null,
  after: Transaction | null,
) {
  patchLists(qc, timeZone, categories, before, after);
  if (before) patchStats(qc, timeZone, categories, before, -1);
  if (after) patchStats(qc, timeZone, categories, after, 1);
}

export type CacheSnapshot = [QueryKey, unknown][];

export async function snapshotTransactionCaches(qc: QueryClient): Promise<CacheSnapshot> {
  await Promise.all([
    qc.cancelQueries({ queryKey: qk.transactionsAll }),
    qc.cancelQueries({ queryKey: qk.statsAll }),
  ]);
  return [
    ...qc.getQueriesData({ queryKey: qk.transactionsAll }),
    ...qc.getQueriesData({ queryKey: qk.statsAll }),
  ];
}

export function restoreSnapshot(qc: QueryClient, snapshot: CacheSnapshot) {
  for (const [key, data] of snapshot) qc.setQueryData(key, data);
}

/** Refetches lists and every stats query (month, archive, trends) after a change. */
export function invalidateTransactionData(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: qk.transactionsAll }),
    qc.invalidateQueries({ queryKey: qk.statsAll }),
  ]);
}
