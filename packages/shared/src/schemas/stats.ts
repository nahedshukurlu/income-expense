import { z } from 'zod';
import { TREND_MONTHS_DEFAULT, TREND_MONTHS_MAX } from '../constants';
import { booleanQuerySchema, monthKeySchema } from './common';
import { transactionSchema } from './transaction';

/**
 * Income comes from INCOME monthly items; expenses are day-level transactions plus
 * EXPENSE monthly items (fixed monthly expenses) that apply to the month.
 *
 * Every stats endpoint accepts `?essential=true|false`. It narrows the **expense**
 * figures (expense totals, breakdowns, daily bars, trend series) to essential or
 * non-essential expenses. Income, net, savings rate and the essential/other split are
 * always computed from everything.
 */
export const statsFilterQuerySchema = z.object({ essential: booleanQuerySchema });
export type StatsFilterQuery = z.infer<typeof statsFilterQuerySchema>;

export const monthSummarySchema = z.object({
  month: z.string(),
  incomeTotal: z.number().int(),
  /** Fixed + day-level expenses (narrowed by `essential` when given). */
  expenseTotal: z.number().int(),
  /** incomeTotal − all expenses of the month; may be negative. */
  net: z.number().int(),
  /** Day-level transactions + monthly items counting in the month. */
  count: z.number().int(),
});
export type MonthSummary = z.infer<typeof monthSummarySchema>;

export const monthsResponseSchema = z.object({ items: z.array(monthSummarySchema) });
export type MonthsResponse = z.infer<typeof monthsResponseSchema>;

export const monthParamsSchema = z.object({ month: monthKeySchema });

export const categoryBreakdownSchema = z.object({
  categoryId: z.string(),
  name: z.string(),
  avatar: z.string(),
  color: z.string(),
  isEssential: z.boolean(),
  total: z.number().int(),
  /** Share of the breakdown's total, 0–100 with 1 decimal. */
  percent: z.number(),
  count: z.number().int(),
});
export type CategoryBreakdown = z.infer<typeof categoryBreakdownSchema>;

export const monthStatsSchema = z.object({
  month: z.string(),

  // Income & savings (always over everything)
  /** Sum of INCOME monthly items applying to the month. */
  incomeTotal: z.number().int(),
  /** Number of income items counting in the month. */
  incomeCount: z.number().int(),
  /** incomeTotal − total expenses. Negative = deficit ("Kəsir"). */
  net: z.number().int(),
  /** net ÷ incomeTotal × 100 (1 decimal); null when there is no income. */
  savingsRate: z.number().nullable(),
  previousMonthNet: z.number().int(),
  incomeByCategory: z.array(categoryBreakdownSchema),

  // Essential split of expenses (always over all expenses)
  essentialTotal: z.number().int(),
  otherTotal: z.number().int(),
  /** incomeTotal − essentialTotal: what is left for everything else. */
  remainingAfterEssential: z.number().int(),
  essentialByCategory: z.array(categoryBreakdownSchema),

  // Expense figures (narrowed by `essential` when given)
  /** fixedExpenseTotal + dailyExpenseTotal. */
  expenseTotal: z.number().int(),
  /** EXPENSE monthly items applying to the month. */
  fixedExpenseTotal: z.number().int(),
  /** Day-level transactions. */
  dailyExpenseTotal: z.number().int(),
  /** Day-level transactions + fixed items counted. */
  expenseCount: z.number().int(),
  /** Day-level expenses only ("Gündəlik xərclərin ortası"). */
  dailyAverage: z.number().int(),
  previousMonthExpenseTotal: z.number().int(),
  /** Change of expenseTotal vs previous month (1 decimal); null when that was 0. */
  expenseChangePercent: z.number().nullable(),
  expenseByCategory: z.array(categoryBreakdownSchema),
  /** Day-level expenses per day; every day of the month, zeros included. */
  byDay: z.array(z.object({ date: z.string(), total: z.number().int() })),
  topExpenses: z.array(transactionSchema),
});
export type MonthStats = z.infer<typeof monthStatsSchema>;

export const trendQuerySchema = statsFilterQuerySchema.extend({
  months: z.coerce.number().int().min(1).max(TREND_MONTHS_MAX).default(TREND_MONTHS_DEFAULT),
});
export type TrendQuery = z.infer<typeof trendQuerySchema>;

export const trendCategorySchema = z.object({
  categoryId: z.string(),
  name: z.string(),
  avatar: z.string(),
  color: z.string(),
  isArchived: z.boolean(),
  isEssential: z.boolean(),
});
export type TrendCategory = z.infer<typeof trendCategorySchema>;

export const trendResponseSchema = z.object({
  /** Oldest → newest. */
  months: z.array(z.string()),
  /** Expense categories with spending (day-level + fixed) in `series[].byCategory` (largest first). */
  categories: z.array(trendCategorySchema),
  /** Expense categories with essential spending in `series[].essentialByCategory`. */
  essentialCategories: z.array(trendCategorySchema),
  series: z.array(
    z.object({
      month: z.string(),
      /** Expenses (narrowed by `essential` when given). */
      total: z.number().int(),
      /** categoryId → expense total (only categories with spending that month). */
      byCategory: z.record(z.string(), z.number().int()),
      income: z.number().int(),
      /** All expenses of the month (not narrowed). */
      expense: z.number().int(),
      /** income − expense. */
      net: z.number().int(),
      essentialTotal: z.number().int(),
      /** categoryId → essential expense total. */
      essentialByCategory: z.record(z.string(), z.number().int()),
    }),
  ),
});
export type TrendResponse = z.infer<typeof trendResponseSchema>;
