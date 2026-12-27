import { z } from 'zod';
import { emailSchema } from './auth';
import { emptyToUndefined, isoDateTimeSchema } from './common';

export const ADMIN_USERS_PAGE_SIZE = 10;

export const adminLoginBodySchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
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

/** Activity of one user (still no amounts, descriptions or category names). */
export const adminUserDetailSchema = adminUserSchema.extend({
  currency: z.string(),
  categoryCount: z.number().int(),
  /** Logins that are still valid (one per device/browser). */
  activeSessions: z.number().int(),
  /** Last sign-in, use of the app (to about 15 minutes) or change of a record. */
  lastActivityAt: isoDateTimeSchema.nullable(),
  /** Records added per month (user's timezone), newest first; months without any are left out. */
  months: z.array(
    z.object({
      month: z.string(),
      transactions: z.number().int(),
      monthlyItems: z.number().int(),
    }),
  ),
});
export type AdminUserDetail = z.infer<typeof adminUserDetailSchema>;

/** DELETE /admin/users/:id: typing the user's email confirms that it's the right account. */
export const adminDeleteUserBodySchema = z.object({ email: emailSchema });
export type AdminDeleteUserBody = z.infer<typeof adminDeleteUserBodySchema>;

export const adminUserListSchema = z.object({
  items: z.array(adminUserSchema),
  /** Users matching the search, over all pages. */
  total: z.number().int(),
});
export type AdminUserList = z.infer<typeof adminUserListSchema>;
