import { z } from 'zod';
import { DESCRIPTION_MAX_LENGTH, MAX_AMOUNT_MINOR } from '../constants';
import {
  booleanQuerySchema,
  dateKeySchema,
  emptyToUndefined,
  idSchema,
  isoDateTimeSchema,
  monthKeySchema,
  timeKeySchema,
} from './common';

/** Category and monthly-item type. Transactions themselves are always day-level expenses. */
export const TRANSACTION_TYPES = ['EXPENSE', 'INCOME'] as const;
export const transactionTypeSchema = z.enum(TRANSACTION_TYPES);
export type TransactionType = z.infer<typeof transactionTypeSchema>;

export const amountMinorSchema = z.number().int().positive().max(MAX_AMOUNT_MINOR);

/** Optional description: trimmed, at most 500 characters; blank becomes null. */
export const descriptionSchema = z
  .string()
  .trim()
  .max(DESCRIPTION_MAX_LENGTH, `Açıqlama ${DESCRIPTION_MAX_LENGTH} simvoldan uzun ola bilməz`)
  .nullish()
  .transform((v) => (v ? v : null));

/** Per-transaction "Əsas xərc" override: null = use the category's value. */
export const isEssentialOverrideSchema = z.boolean().nullable();

/** A day-level expense (income is month-based: see monthly items). */
export const transactionSchema = z.object({
  id: z.string(),
  categoryId: z.string(),
  amountMinor: z.number().int(),
  description: z.string().nullable(),
  isEssential: isEssentialOverrideSchema,
  /** When the money was spent (UTC instant). */
  spentAt: isoDateTimeSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type Transaction = z.infer<typeof transactionSchema>;

/**
 * `date` is the calendar day picked in the form and `time` the optional time of day
 * (user's timezone). The server turns them into `spentAt` (see `resolveSpentAt`): no time
 * means now for today and 00:00 for an earlier day. The category must be an expense
 * category.
 */
export const createTransactionBodySchema = z.object({
  amountMinor: amountMinorSchema,
  categoryId: idSchema,
  description: descriptionSchema,
  isEssential: isEssentialOverrideSchema.optional(),
  date: dateKeySchema,
  time: timeKeySchema.optional(),
});
export type CreateTransactionBody = z.input<typeof createTransactionBodySchema>;

export const updateTransactionBodySchema = z
  .object({
    amountMinor: amountMinorSchema.optional(),
    categoryId: idSchema.optional(),
    description: descriptionSchema.optional(),
    isEssential: isEssentialOverrideSchema.optional(),
    date: dateKeySchema.optional(),
    /** Sets the time on the new `date`, or on the current day when no date is sent. */
    time: timeKeySchema.optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: 'Ən azı bir sahə göndərilməlidir',
  });
export type UpdateTransactionBody = z.input<typeof updateTransactionBodySchema>;

export const listTransactionsQuerySchema = z.object({
  month: z.preprocess(emptyToUndefined, monthKeySchema.optional()),
  categoryId: z.preprocess(emptyToUndefined, idSchema.optional()),
  /** true: only essential expenses; false: only non-essential expenses (effective value). */
  essential: booleanQuerySchema,
  cursor: z.preprocess(emptyToUndefined, z.string().max(200).optional()),
});
export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;

export const transactionPageSchema = z.object({
  items: z.array(transactionSchema),
  /** Opaque cursor for the next page, or null on the last page. */
  nextCursor: z.string().nullable(),
});
export type TransactionPage = z.infer<typeof transactionPageSchema>;
