import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type {
  Category,
  CategoryBreakdown,
  MonthStats,
  MonthSummary,
  Transaction,
} from '@expense/shared';
import { qk, type TransactionsFilter } from './queries';
import {
  adjustMonthStats,
  applyTransactionChange,
  applyUpdateBody,
  isEssentialTx,
  timeForBody,
  type TransactionsData,
} from './transaction-cache';

const TZ = 'Asia/Baku';
const NOW = new Date('2026-12-10T08:00:00.000Z'); // 10 Dec 12:00 Baku

const cat = (id: string, name: string, isEssential = false): Category => ({
  id,
  name,
  avatar: '📦',
  color: '#16A34A',
  type: 'EXPENSE',
  isEssential,
  sortOrder: 0,
  isArchived: false,
  createdAt: '2026-01-01T00:00:00.000Z',
});
const food = cat('cat-food', 'Ərzaq');
const housing = cat('cat-house', 'Mənzil', true);
const categories = new Map([food, housing].map((c) => [c.id, c]));

const tx = (
  id: string,
  amountMinor: number,
  spentAt: string,
  extra: Partial<Transaction> = {},
): Transaction => ({
  id,
  categoryId: food.id,
  amountMinor,
  description: null,
  isEssential: null,
  spentAt,
  createdAt: spentAt,
  updatedAt: spentAt,
  ...extra,
});

/**
 * Stats the way the API builds them (unfiltered): `items` are day-level expenses;
 * `income` and `fixed` stand for monthly items (not patched by the cache).
 */
function stats(
  month: string,
  items: Transaction[],
  { income = 0, fixed = 0, previousMonthExpenseTotal = 0 } = {},
): MonthStats {
  const sum = (list: Transaction[]) => list.reduce((s, t) => s + t.amountMinor, 0);
  const essential = sum(items.filter((t) => isEssentialTx(t, categories)));
  const daily = sum(items);
  const expenseTotal = daily + fixed;
  const net = income - expenseTotal;
  const breakdown = (list: Transaction[]): CategoryBreakdown[] =>
    list.length
      ? [
          {
            categoryId: list[0]!.categoryId,
            name: '',
            avatar: '',
            color: '',
            isEssential: false,
            total: sum(list),
            count: list.length,
            percent: 100,
          },
        ]
      : [];
  return {
    month,
    incomeTotal: income,
    incomeCount: income ? 1 : 0,
    net,
    savingsRate: income ? Math.round((net / income) * 1000) / 10 : null,
    previousMonthNet: 0,
    incomeByCategory: [],
    essentialTotal: essential,
    otherTotal: expenseTotal - essential,
    remainingAfterEssential: income - essential,
    essentialByCategory: breakdown(items.filter((t) => isEssentialTx(t, categories))),
    expenseTotal,
    fixedExpenseTotal: fixed,
    dailyExpenseTotal: daily,
    expenseCount: items.length + (fixed ? 1 : 0),
    dailyAverage: 0,
    previousMonthExpenseTotal,
    expenseChangePercent: null,
    expenseByCategory: breakdown(items),
    byDay: [],
    topExpenses: items,
  };
}

const page = (items: Transaction[]): TransactionsData => ({
  pages: [{ items, nextCursor: null }],
  pageParams: [null],
});

const filter = (month: string, extra: Partial<TransactionsFilter> = {}): TransactionsFilter => ({
  month,
  categoryId: null,
  essential: 'all',
  ...extra,
});

describe('applyUpdateBody (optimistic edit)', () => {
  const before = tx('e1', 900, '2026-12-03T15:47:00.000Z'); // 3 Dec 19:47 Baku

  it('keeps the original time when the date is unchanged', () => {
    const after = applyUpdateBody(before, { amountMinor: 950, date: '2026-12-03' }, TZ, NOW);
    expect(after.spentAt).toBe(before.spentAt);
    expect(after.amountMinor).toBe(950);
  });

  it('another past day without a time gets 00:00; today gets the current time', () => {
    expect(applyUpdateBody(before, { date: '2026-11-15' }, TZ, NOW).spentAt).toBe(
      '2026-11-14T20:00:00.000Z',
    );
    expect(applyUpdateBody(before, { date: '2026-12-10' }, TZ, NOW).spentAt).toBe(
      NOW.toISOString(),
    );
  });

  it('a chosen time is set on the new or the current day', () => {
    expect(applyUpdateBody(before, { date: '2026-11-15', time: '21:30' }, TZ, NOW).spentAt).toBe(
      '2026-11-15T17:30:00.000Z',
    );
    expect(applyUpdateBody(before, { time: '08:05' }, TZ, NOW).spentAt).toBe(
      '2026-12-03T04:05:00.000Z',
    );
  });

  it('trims the description and turns empty into null', () => {
    expect(applyUpdateBody(before, { description: '  Araz market ' }, TZ, NOW).description).toBe(
      'Araz market',
    );
    expect(applyUpdateBody(before, { description: '   ' }, TZ, NOW).description).toBeNull();
  });

  it('applies the essential override', () => {
    expect(applyUpdateBody(before, { isEssential: true }, TZ, NOW).isEssential).toBe(true);
    expect(applyUpdateBody(before, { amountMinor: 1 }, TZ, NOW).isEssential).toBeNull();
  });
});

describe('timeForBody (expense form)', () => {
  const today = '2026-12-10';
  const original = { date: '2026-12-03', time: '19:47' };

  it('creating: the chosen time, or 00:00; nothing for today', () => {
    expect(timeForBody({ date: '2026-12-03', time: '08:30' }, null, today)).toEqual({
      time: '08:30',
    });
    expect(timeForBody({ date: '2026-12-03', time: '' }, null, today)).toEqual({ time: '00:00' });
    expect(timeForBody({ date: today, time: '' }, null, today)).toEqual({});
  });

  it('editing: sends a changed time (the bug: it was never sent)', () => {
    expect(timeForBody({ date: '2026-12-03', time: '21:05' }, original, today)).toEqual({
      time: '21:05',
    });
    // Cleared → 00:00
    expect(timeForBody({ date: '2026-12-03', time: '' }, original, today)).toEqual({
      time: '00:00',
    });
    // Another day keeps the shown time
    expect(timeForBody({ date: '2026-12-01', time: '19:47' }, original, today)).toEqual({
      time: '19:47',
    });
  });

  it('editing without touching day or time keeps the stored time', () => {
    expect(timeForBody({ date: '2026-12-03', time: '19:47' }, original, today)).toEqual({});
    expect(timeForBody({ date: today, time: '19:47' }, original, today)).toEqual({});
  });
});

describe('isEssentialTx (effective value)', () => {
  const at = NOW.toISOString();
  it('uses the override when set, otherwise the category', () => {
    expect(isEssentialTx(tx('a', 1, at, { categoryId: housing.id }), categories)).toBe(true);
    expect(
      isEssentialTx(tx('b', 1, at, { categoryId: housing.id, isEssential: false }), categories),
    ).toBe(false);
    expect(isEssentialTx(tx('c', 1, at, { isEssential: true }), categories)).toBe(true);
    expect(isEssentialTx(tx('d', 1, at), categories)).toBe(false);
  });
});

describe('adjustMonthStats (day-level expenses on top of monthly items)', () => {
  const day = '2026-12-05T08:00:00.000Z';
  // Salary 3 000 ₼ and a fixed mortgage 1 000 ₼ (monthly items), groceries 500 ₼.
  const base = stats('2026-12', [tx('f', 50_000, day)], { income: 300_000, fixed: 100_000 });

  it('adds to the day-level total only; fixed and income stay', () => {
    const next = adjustMonthStats(base, tx('g', 20_000, day), 1, TZ, categories, 'all', NOW);
    expect(next).toMatchObject({
      incomeTotal: 300_000,
      fixedExpenseTotal: 100_000,
      dailyExpenseTotal: 70_000,
      expenseTotal: 170_000,
      net: 130_000,
      savingsRate: 43.3,
      dailyAverage: 7_000, // 700 ₼ / 10 days — fixed expenses not included
    });
  });

  it('splits into essential and other and updates what is left after essential', () => {
    const next = adjustMonthStats(
      base,
      tx('k', 20_000, day, { categoryId: housing.id }),
      1,
      TZ,
      categories,
      'all',
      NOW,
    );
    expect(next).toMatchObject({ essentialTotal: 20_000, remainingAfterEssential: 280_000 });
  });

  it('with the "Əsas" filter only essential expenses change the expense figures', () => {
    const filtered = { ...base, expenseTotal: 0, dailyExpenseTotal: 0, expenseCount: 0 };
    const other = adjustMonthStats(filtered, tx('o', 5_000, day), 1, TZ, categories, 'essential');
    expect(other).toMatchObject({ expenseTotal: 0, otherTotal: base.otherTotal + 5_000 });
    const essential = adjustMonthStats(
      filtered,
      tx('e', 5_000, day, { isEssential: true }),
      1,
      TZ,
      categories,
      'essential',
      NOW,
    );
    expect(essential).toMatchObject({ expenseTotal: 5_000, dailyExpenseTotal: 5_000 });
  });

  it('savings rate stays null without income', () => {
    const noIncome = stats('2026-12', [tx('f', 50_000, day)]);
    const next = adjustMonthStats(noIncome, tx('g', 1_000, day), 1, TZ, categories, 'all', NOW);
    expect(next).toMatchObject({ savingsRate: null, net: -51_000 });
  });
});

describe('optimistic caches across months and filters', () => {
  it('moves an expense to another month in lists, stats and the archive', () => {
    const qc = new QueryClient();
    const nov = [tx('n1', 1000, '2026-11-20T08:00:00.000Z')];
    const moving = tx('d2', 500, '2026-12-08T08:00:00.000Z');
    const dec = [moving, tx('d1', 2000, '2026-12-05T08:00:00.000Z')];

    qc.setQueryData(qk.transactions(filter('2026-11')), page(nov));
    qc.setQueryData(qk.transactions(filter('2026-12')), page(dec));
    qc.setQueryData(qk.monthStats('2026-11'), stats('2026-11', nov));
    qc.setQueryData(
      qk.monthStats('2026-12'),
      stats('2026-12', dec, { previousMonthExpenseTotal: 1000 }),
    );
    qc.setQueryData<MonthSummary[]>(qk.months, [
      { month: '2026-12', incomeTotal: 0, expenseTotal: 2500, net: -2500, count: 2 },
      { month: '2026-11', incomeTotal: 0, expenseTotal: 1000, net: -1000, count: 1 },
    ]);

    const after = applyUpdateBody(moving, { date: '2026-11-15' }, TZ, NOW);
    applyTransactionChange(qc, TZ, categories, moving, after);

    const ids = (month: string) =>
      qc
        .getQueryData<TransactionsData>(qk.transactions(filter(month)))!
        .pages.flatMap((p) => p.items.map((e) => e.id));
    expect(ids('2026-12')).toEqual(['d1']);
    expect(ids('2026-11')).toEqual(['n1', 'd2']); // newest first: 20 Nov, then 15 Nov

    const decStats = qc.getQueryData<MonthStats>(qk.monthStats('2026-12'))!;
    const novStats = qc.getQueryData<MonthStats>(qk.monthStats('2026-11'))!;
    expect(decStats).toMatchObject({
      expenseTotal: 2000,
      expenseCount: 1,
      previousMonthExpenseTotal: 1500,
      previousMonthNet: -500,
    });
    expect(novStats).toMatchObject({ expenseTotal: 1500, expenseCount: 2, net: -1500 });
    expect(decStats.topExpenses.map((e) => e.id)).toEqual(['d1']);
    expect(novStats.topExpenses.map((e) => e.id)).toContain('d2');

    expect(qc.getQueryData<MonthSummary[]>(qk.months)).toEqual([
      { month: '2026-12', incomeTotal: 0, expenseTotal: 2000, net: -2000, count: 1 },
      { month: '2026-11', incomeTotal: 0, expenseTotal: 1500, net: -1500, count: 2 },
    ]);
  });

  it('a new expense lands only in lists whose essential filter it matches', () => {
    const qc = new QueryClient();
    const keys = {
      all: qk.transactions(filter('2026-12')),
      essential: qk.transactions(filter('2026-12', { essential: 'essential' })),
      other: qk.transactions(filter('2026-12', { essential: 'other' })),
    };
    for (const key of Object.values(keys)) qc.setQueryData(key, page([]));

    applyTransactionChange(
      qc,
      TZ,
      categories,
      null,
      tx('h1', 2_500, '2026-12-01T08:00:00.000Z', { categoryId: housing.id }),
    );

    const count = (key: readonly unknown[]) =>
      qc.getQueryData<TransactionsData>(key)!.pages[0]!.items.length;
    expect(count(keys.all)).toBe(1);
    expect(count(keys.essential)).toBe(1);
    expect(count(keys.other)).toBe(0);
  });
});
