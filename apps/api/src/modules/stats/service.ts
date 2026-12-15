import {
  computeChangePercent,
  computeDailyAverage,
  computeNet,
  computePercent,
  computeRemainingAfterEssential,
  computeSavingsRate,
  currentMonthKey,
  monthDays,
  monthRange,
  monthsBetween,
  resolveMonthlyItem,
  shiftMonth,
  type CategoryBreakdown,
  type MonthStats,
  type MonthSummary,
  type TransactionType,
  type TrendCategory,
  type TrendResponse,
} from '@expense/shared';
import type { Db } from '../../db.ts';
import type { Category as CategoryRow } from '../../generated/prisma/client.ts';
import { Errors } from '../../lib/errors.ts';
import { loadMonthlyItems, type ItemWithHistory } from '../monthly-items/service.ts';
import { essentialWhere, toTransactionDto } from '../transactions/service.ts';

/** Postgres SUM()/COUNT() can come back as bigint, string or number depending on the driver path. */
const num = (v: bigint | number | string | null | undefined): number => (v == null ? 0 : Number(v));

/**
 * One row per (type, category, effective essential flag, source). Day-level transactions
 * (`fixed: false`, always EXPENSE) come grouped from SQL; monthly items (`fixed: true`)
 * are resolved per month in code, one row each.
 */
interface Row {
  type: TransactionType;
  categoryId: string;
  essential: boolean;
  fixed: boolean;
  total: number;
  count: number;
}

interface SqlGroupRow {
  categoryId: string;
  essential: boolean;
  total: bigint;
  count: number;
}

const fromSql = (r: SqlGroupRow): Row => ({
  type: 'EXPENSE',
  categoryId: r.categoryId,
  essential: r.essential,
  fixed: false,
  total: num(r.total),
  count: num(r.count),
});

/** Monthly items counting in `month` (within the period, not skipped). */
function itemRows(items: ItemWithHistory[], month: string): Row[] {
  return items.flatMap((item) => {
    const r = resolveMonthlyItem(item, month);
    if (!r?.counts) return [];
    return [
      {
        type: item.type,
        categoryId: item.categoryId,
        essential: item.type === 'EXPENSE' && item.isEssential,
        fixed: true,
        total: r.amountMinor,
        count: 1,
      },
    ];
  });
}

/** Does an expense with this effective essential flag pass the `essential` filter? */
const passes = (essential: boolean, filter: boolean | undefined) =>
  filter === undefined || essential === filter;

/**
 * Income is month-based (INCOME monthly items); expenses are day-level transactions plus
 * EXPENSE monthly items (fixed expenses). Day-level grouping by month/day happens in
 * PostgreSQL with `AT TIME ZONE <user tz>`; monthly items are few per user and are
 * resolved in code with plain `YYYY-MM` keys.
 *
 * A transaction's essential flag is `COALESCE(t."isEssential", c."isEssential")`; a
 * monthly item has its own flag. The optional `essential` filter narrows the expense
 * figures only; income, net and the essential split always use everything.
 * Stats never contain months after the current one.
 */
export class StatsService {
  constructor(
    private readonly db: Db,
    private readonly now: () => Date,
  ) {}

  private async timezoneOf(userId: string): Promise<string> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    if (!user) throw Errors.unauthorized();
    return user.timezone;
  }

  /**
   * Every month from the earliest of (first transaction month, earliest item start)
   * to the current month, newest first.
   */
  async months(userId: string, essential?: boolean): Promise<MonthSummary[]> {
    const tz = await this.timezoneOf(userId);
    const [rows, items] = await Promise.all([
      this.db.$queryRaw<(SqlGroupRow & { month: string })[]>`
        SELECT to_char(t."spentAt" AT TIME ZONE ${tz}::text, 'YYYY-MM') AS month,
               '' AS "categoryId",
               COALESCE(t."isEssential", c."isEssential") AS essential,
               SUM(t."amountMinor")::bigint AS total,
               COUNT(*)::int AS count
        FROM "Transaction" t
        JOIN "Category" c ON c."id" = t."categoryId"
        WHERE t."userId" = ${userId}
        GROUP BY 1, 3`,
      loadMonthlyItems(this.db, userId),
    ]);
    const current = currentMonthKey(tz, this.now());
    const starts = [...rows.map((r) => r.month), ...items.map((i) => i.startMonth)];
    if (starts.length === 0) return [];
    const first = starts.reduce((a, b) => (a < b ? a : b));

    const txByMonth = new Map<string, Row[]>();
    for (const r of rows) txByMonth.set(r.month, [...(txByMonth.get(r.month) ?? []), fromSql(r)]);

    return monthsBetween(first, current)
      .reverse()
      .map((month) => {
        const all = [...(txByMonth.get(month) ?? []), ...itemRows(items, month)];
        const expenses = all.filter((r) => r.type === 'EXPENSE');
        const income = sum(all.filter((r) => r.type === 'INCOME'));
        return {
          month,
          incomeTotal: income,
          expenseTotal: sum(expenses.filter((r) => passes(r.essential, essential))),
          net: computeNet(income, sum(expenses)),
          count: count(all),
        };
      });
  }

  /** Day-level expense totals per (category, essential) for [start, end). */
  private dayLevelGroups(userId: string, start: Date, end: Date) {
    return this.db.$queryRaw<SqlGroupRow[]>`
      SELECT t."categoryId",
             COALESCE(t."isEssential", c."isEssential") AS essential,
             SUM(t."amountMinor")::bigint AS total,
             COUNT(*)::int AS count
      FROM "Transaction" t
      JOIN "Category" c ON c."id" = t."categoryId"
      WHERE t."userId" = ${userId} AND t."spentAt" >= ${start} AND t."spentAt" < ${end}
      GROUP BY 1, 2`;
  }

  async month(userId: string, month: string, essential?: boolean): Promise<MonthStats> {
    const tz = await this.timezoneOf(userId);
    const { start, end } = monthRange(month, tz);
    const prevMonth = shiftMonth(month, -1);
    const prev = monthRange(prevMonth, tz);
    const filter = essential ?? null;
    // Recurring items never produce data for months after the current one.
    const isFuture = month > currentMonthKey(tz, this.now());

    const [groups, prevGroups, dayRows, top, categories, items] = await Promise.all([
      this.dayLevelGroups(userId, start, end),
      this.dayLevelGroups(userId, prev.start, prev.end),
      this.db.$queryRaw<{ date: string; total: bigint }[]>`
        SELECT to_char(t."spentAt" AT TIME ZONE ${tz}::text, 'YYYY-MM-DD') AS date,
               SUM(t."amountMinor")::bigint AS total
        FROM "Transaction" t
        JOIN "Category" c ON c."id" = t."categoryId"
        WHERE t."userId" = ${userId}
          AND t."spentAt" >= ${start} AND t."spentAt" < ${end}
          AND (${filter}::boolean IS NULL
               OR COALESCE(t."isEssential", c."isEssential") = ${filter}::boolean)
        GROUP BY 1`,
      this.db.transaction.findMany({
        where: {
          userId,
          spentAt: { gte: start, lt: end },
          ...(essential === undefined ? {} : essentialWhere(essential)),
        },
        orderBy: [{ amountMinor: 'desc' }, { spentAt: 'desc' }, { id: 'desc' }],
        take: 5,
      }),
      this.db.category.findMany({ where: { userId } }),
      loadMonthlyItems(this.db, userId),
    ]);
    const categoryById = new Map(categories.map((c) => [c.id, c]));

    const rows = [...groups.map(fromSql), ...(isFuture ? [] : itemRows(items, month))];
    const prevRows = [...prevGroups.map(fromSql), ...itemRows(items, prevMonth)];

    const income = rows.filter((r) => r.type === 'INCOME');
    const expenses = rows.filter((r) => r.type === 'EXPENSE');
    const filtered = expenses.filter((r) => passes(r.essential, essential));
    const essentialRows = expenses.filter((r) => r.essential);

    const incomeTotal = sum(income);
    const expenseAll = sum(expenses);
    const essentialTotal = sum(essentialRows);
    const expenseTotal = sum(filtered);
    const dailyExpenseTotal = sum(filtered.filter((r) => !r.fixed));
    const net = computeNet(incomeTotal, expenseAll);

    const prevIncome = sum(prevRows.filter((r) => r.type === 'INCOME'));
    const prevExpenses = prevRows.filter((r) => r.type === 'EXPENSE');
    const previousMonthExpenseTotal = sum(
      prevExpenses.filter((r) => passes(r.essential, essential)),
    );

    const dayTotals = new Map(dayRows.map((r) => [r.date, num(r.total)]));

    return {
      month,
      incomeTotal,
      incomeCount: count(income),
      net,
      savingsRate: computeSavingsRate(net, incomeTotal),
      previousMonthNet: computeNet(prevIncome, sum(prevExpenses)),
      incomeByCategory: breakdown(income, categoryById),

      essentialTotal,
      otherTotal: expenseAll - essentialTotal,
      remainingAfterEssential: computeRemainingAfterEssential(incomeTotal, essentialTotal),
      essentialByCategory: breakdown(essentialRows, categoryById),

      expenseTotal,
      fixedExpenseTotal: expenseTotal - dailyExpenseTotal,
      dailyExpenseTotal,
      expenseCount: count(filtered),
      // "Gündəlik xərclərin ortası": day-level expenses only.
      dailyAverage: computeDailyAverage(dailyExpenseTotal, month, tz, this.now()),
      previousMonthExpenseTotal,
      expenseChangePercent: computeChangePercent(expenseTotal, previousMonthExpenseTotal),
      expenseByCategory: breakdown(filtered, categoryById),
      // Every day of the month (zeros included) so the bar chart has a stable x-axis.
      byDay: monthDays(month).map((date) => ({ date, total: dayTotals.get(date) ?? 0 })),
      topExpenses: top.map(toTransactionDto),
    };
  }

  /**
   * Per month for the last `months` months (current month included): expenses by
   * category, income, all expenses, net, and essential expenses by category.
   */
  async trend(userId: string, months: number, essential?: boolean): Promise<TrendResponse> {
    const tz = await this.timezoneOf(userId);
    const last = currentMonthKey(tz, this.now());
    const first = shiftMonth(last, -(months - 1));
    const monthKeys = monthsBetween(first, last);
    const start = monthRange(first, tz).start;
    const end = monthRange(last, tz).end;

    const [sqlRows, categories, items] = await Promise.all([
      this.db.$queryRaw<(SqlGroupRow & { month: string })[]>`
        SELECT to_char(t."spentAt" AT TIME ZONE ${tz}::text, 'YYYY-MM') AS month,
               t."categoryId",
               COALESCE(t."isEssential", c."isEssential") AS essential,
               SUM(t."amountMinor")::bigint AS total,
               COUNT(*)::int AS count
        FROM "Transaction" t
        JOIN "Category" c ON c."id" = t."categoryId"
        WHERE t."userId" = ${userId} AND t."spentAt" >= ${start} AND t."spentAt" < ${end}
        GROUP BY 1, 2, 3`,
      this.db.category.findMany({ where: { userId } }),
      loadMonthlyItems(this.db, userId),
    ]);
    const rows: (Row & { month: string })[] = [
      ...sqlRows.map((r) => ({ ...fromSql(r), month: r.month })),
      ...monthKeys.flatMap((month) => itemRows(items, month).map((r) => ({ ...r, month }))),
    ];

    const series = monthKeys.map((month) => ({
      month,
      total: 0,
      byCategory: {} as Record<string, number>,
      income: 0,
      expense: 0,
      net: 0,
      essentialTotal: 0,
      essentialByCategory: {} as Record<string, number>,
    }));
    const seriesByMonth = new Map(series.map((s) => [s.month, s]));
    const categoryTotals = new Map<string, number>();
    const essentialTotals = new Map<string, number>();
    const add = (map: Map<string, number>, id: string, t: number) =>
      map.set(id, (map.get(id) ?? 0) + t);

    for (const r of rows) {
      const s = seriesByMonth.get(r.month);
      if (!s) continue;
      const t = r.total;
      if (r.type === 'INCOME') {
        s.income += t;
        continue;
      }
      s.expense += t;
      if (passes(r.essential, essential)) {
        s.byCategory[r.categoryId] = (s.byCategory[r.categoryId] ?? 0) + t;
        s.total += t;
        add(categoryTotals, r.categoryId, t);
      }
      if (r.essential) {
        s.essentialByCategory[r.categoryId] = (s.essentialByCategory[r.categoryId] ?? 0) + t;
        s.essentialTotal += t;
        add(essentialTotals, r.categoryId, t);
      }
    }
    for (const s of series) s.net = computeNet(s.income, s.expense);

    const categoryById = new Map(categories.map((c) => [c.id, c]));
    return {
      months: monthKeys,
      categories: trendCategories(categoryTotals, categoryById),
      essentialCategories: trendCategories(essentialTotals, categoryById),
      series,
    };
  }
}

const sum = (rows: Row[]) => rows.reduce((s, r) => s + r.total, 0);
const count = (rows: Row[]) => rows.reduce((s, r) => s + r.count, 0);

/** Groups rows by category (a category can appear with both essential flags) into a breakdown. */
function breakdown(rows: Row[], categoryById: Map<string, CategoryRow>): CategoryBreakdown[] {
  const byCategory = new Map<string, { total: number; count: number }>();
  for (const r of rows) {
    const cur = byCategory.get(r.categoryId) ?? { total: 0, count: 0 };
    byCategory.set(r.categoryId, {
      total: cur.total + r.total,
      count: cur.count + r.count,
    });
  }
  const total = sum(rows);
  return [...byCategory.entries()]
    .map(([categoryId, v]) => {
      const c = categoryById.get(categoryId);
      return {
        categoryId,
        name: c?.name ?? '—',
        avatar: c?.avatar ?? '📦',
        color: c?.color.toUpperCase() ?? '#64748B',
        isEssential: c?.isEssential ?? false,
        total: v.total,
        percent: computePercent(v.total, total),
        count: v.count,
      };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'az'));
}

function trendCategories(
  totals: Map<string, number>,
  categoryById: Map<string, CategoryRow>,
): TrendCategory[] {
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .flatMap(([id]) => {
      const c = categoryById.get(id);
      return c
        ? [
            {
              categoryId: c.id,
              name: c.name,
              avatar: c.avatar,
              color: c.color.toUpperCase(),
              isArchived: c.isArchived,
              isEssential: c.isEssential,
            },
          ]
        : [];
    });
}
