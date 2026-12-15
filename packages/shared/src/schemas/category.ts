import { z } from 'zod';
import { hexColorSchema, isoDateTimeSchema } from './common';
import { transactionTypeSchema } from './transaction';

export const CATEGORY_NAME_MAX_LENGTH = 40;

export const categoryNameSchema = z.string().trim().min(1).max(CATEGORY_NAME_MAX_LENGTH);
/** Emoji (may be several code points, e.g. "🍽️") or an icon key. */
export const avatarSchema = z.string().trim().min(1).max(32);

export const categorySchema = z.object({
  id: z.string(),
  name: z.string(),
  avatar: z.string(),
  color: z.string(),
  /** Expense or income category; fixed once created. */
  type: transactionTypeSchema,
  /** "Əsas xərc" (essential expense) by default; always false for income categories. */
  isEssential: z.boolean(),
  isArchived: z.boolean(),
  sortOrder: z.number().int(),
  createdAt: isoDateTimeSchema,
});
export type Category = z.infer<typeof categorySchema>;

export const categoryListSchema = z.object({ items: z.array(categorySchema) });
export type CategoryList = z.infer<typeof categoryListSchema>;

export const createCategoryBodySchema = z
  .object({
    type: transactionTypeSchema.default('EXPENSE'),
    name: categoryNameSchema,
    avatar: avatarSchema,
    color: hexColorSchema,
    isEssential: z.boolean().default(false),
  })
  .refine((v) => v.type === 'EXPENSE' || !v.isEssential, {
    path: ['isEssential'],
    message: 'Yalnız xərc kateqoriyası əsas ola bilər',
  });
export type CreateCategoryBody = z.input<typeof createCategoryBodySchema>;

export const updateCategoryBodySchema = z
  .object({
    name: categoryNameSchema.optional(),
    avatar: avatarSchema.optional(),
    color: hexColorSchema.optional(),
    isEssential: z.boolean().optional(),
    isArchived: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: 'Ən azı bir sahə göndərilməlidir',
  });
export type UpdateCategoryBody = z.infer<typeof updateCategoryBodySchema>;

export const deleteCategoryResponseSchema = z.object({
  /** "archived" when the category still has transactions, otherwise "deleted". */
  result: z.enum(['deleted', 'archived']),
});
export type DeleteCategoryResponse = z.infer<typeof deleteCategoryResponseSchema>;
