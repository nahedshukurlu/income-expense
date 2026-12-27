import { z } from 'zod';
import { emptyToUndefined, isoDateTimeSchema } from './common';

export const ADMIN_USERS_PAGE_SIZE = 50;

export const adminLoginBodySchema = z.object({
  password: z.string().min(1).max(128),
  keyword: z.string().min(1).max(128),
});
export type AdminLoginBody = z.infer<typeof adminLoginBodySchema>;

export const adminUsersQuerySchema = z.object({
  /** Part of the name or email. */
  search: z.preprocess(emptyToUndefined, z.string().trim().max(254).optional()),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;

/** Account details and record counts only: amounts and descriptions stay private. */
export const adminUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  timezone: z.string(),
  createdAt: isoDateTimeSchema,
  lastLoginAt: isoDateTimeSchema.nullable(),
  transactionCount: z.number().int(),
  monthlyItemCount: z.number().int(),
});
export type AdminUser = z.infer<typeof adminUserSchema>;

export const adminUserListSchema = z.object({
  items: z.array(adminUserSchema),
  /** Users matching the search, over all pages. */
  total: z.number().int(),
});
export type AdminUserList = z.infer<typeof adminUserListSchema>;
