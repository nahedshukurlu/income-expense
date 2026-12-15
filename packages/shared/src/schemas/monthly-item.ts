import { z } from 'zod';
import { emptyToUndefined, isoDateTimeSchema, idSchema, monthKeySchema } from './common';
import { amountMinorSchema, transactionTypeSchema } from './transaction';

export const MONTHLY_ITEM_TITLE_MAX_LENGTH = 60;

const INCOME_NOT_ESSENTIAL = 'Gəlir əsas xərc kimi qeyd oluna bilməz';
const END_BEFORE_START = 'Bitmə ayı başlanğıc ayından əvvəl ola bilməz';

export const monthlyItemTitleSchema = z
  .string()
  .trim()
  .min(1, 'Ad yazın')
  .max(
    MONTHLY_ITEM_TITLE_MAX_LENGTH,
    `Ad ${MONTHLY_ITEM_TITLE_MAX_LENGTH} simvoldan uzun ola bilməz`,
  );

export const monthlyAmountVersionSchema = z.object({
  effectiveFrom: z.string(),
  amountMinor: z.number().int(),
});
export type MonthlyAmountVersionDto = z.infer<typeof monthlyAmountVersionSchema>;

export const monthlyOverrideSchema = z.object({
  month: z.string(),
  amountMinor: z.number().int().nullable(),
  isSkipped: z.boolean(),
});
export type MonthlyOverrideDto = z.infer<typeof monthlyOverrideSchema>;

/** A month-based income or fixed expense with its full history. */
export const monthlyItemSchema = z.object({
  id: z.string(),
  type: transactionTypeSchema,
  categoryId: z.string(),
  title: z.string(),
  /** "Əsas xərc"; always false for income. */
  isEssential: z.boolean(),
  startMonth: z.string(),
  /** Last month it applies to; null = no end. One-time items have endMonth = startMonth. */
  endMonth: z.string().nullable(),
  isRecurring: z.boolean(),
  /** Amount versions, oldest first. */
  amounts: z.array(monthlyAmountVersionSchema),
  /** Single-month exceptions, oldest first. */
  overrides: z.array(monthlyOverrideSchema),
  /** Amount in effect in the current month (or the latest version if it hasn't started). */
  currentAmountMinor: z.number().int(),
  /** Applies (and isn't skipped) in the current month. */
  isActiveThisMonth: z.boolean(),
  /** The period is over (endMonth before the current month). */
  isEnded: z.boolean(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type MonthlyItem = z.infer<typeof monthlyItemSchema>;

/** An item as it applies to one month (GET /monthly-items?month=). */
export const monthlyItemInMonthSchema = monthlyItemSchema.extend({
  month: z.string(),
  /** Resolved amount for the month. */
  amountMinor: z.number().int(),
  isOverridden: z.boolean(),
  isSkipped: z.boolean(),
});
export type MonthlyItemInMonth = z.infer<typeof monthlyItemInMonthSchema>;

export const monthlyItemListSchema = z.object({ items: z.array(monthlyItemSchema) });
export type MonthlyItemList = z.infer<typeof monthlyItemListSchema>;

export const monthlyItemMonthListSchema = z.object({
  month: z.string(),
  items: z.array(monthlyItemInMonthSchema),
});
export type MonthlyItemMonthList = z.infer<typeof monthlyItemMonthListSchema>;

export const listMonthlyItemsQuerySchema = z.object({
  month: z.preprocess(emptyToUndefined, monthKeySchema.optional()),
});

export const createMonthlyItemBodySchema = z
  .object({
    type: transactionTypeSchema,
    categoryId: idSchema,
    title: monthlyItemTitleSchema,
    amountMinor: amountMinorSchema,
    startMonth: monthKeySchema,
    /** false → one-time item (endMonth = startMonth). */
    recurring: z.boolean().default(true),
    /** Only for recurring items; null/missing = no end. */
    endMonth: monthKeySchema.nullish(),
    /** Expense items default to essential; income is never essential. */
    isEssential: z.boolean().optional(),
  })
  .refine((v) => v.type === 'EXPENSE' || !v.isEssential, {
    path: ['isEssential'],
    message: INCOME_NOT_ESSENTIAL,
  })
  .refine((v) => !v.recurring || v.endMonth == null || v.endMonth >= v.startMonth, {
    path: ['endMonth'],
    message: END_BEFORE_START,
  });
export type CreateMonthlyItemBody = z.input<typeof createMonthlyItemBodySchema>;

export const updateMonthlyItemBodySchema = z
  .object({
    title: monthlyItemTitleSchema.optional(),
    categoryId: idSchema.optional(),
    isEssential: z.boolean().optional(),
    /** null = no end. Must not be before startMonth. */
    endMonth: monthKeySchema.nullable().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: 'Ən azı bir sahə göndərilməlidir',
  });
export type UpdateMonthlyItemBody = z.input<typeof updateMonthlyItemBodySchema>;

export const AMOUNT_SCOPES = ['only_this_month', 'from_this_month', 'all_months'] as const;
export const amountScopeSchema = z.enum(AMOUNT_SCOPES);
export type AmountScope = z.infer<typeof amountScopeSchema>;

export const setMonthlyAmountBodySchema = z.object({
  amountMinor: amountMinorSchema,
  month: monthKeySchema,
  scope: amountScopeSchema,
});
export type SetMonthlyAmountBody = z.input<typeof setMonthlyAmountBodySchema>;

export const monthBodySchema = z.object({ month: monthKeySchema });
export type MonthBody = z.infer<typeof monthBodySchema>;
