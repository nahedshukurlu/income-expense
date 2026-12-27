import { z } from 'zod';
import { MONTH_KEY_REGEX, TIME_KEY_REGEX, isDateKey } from '../month';
import { isValidTimeZone } from '../timezone';

/** Treats "" (e.g. `?categoryId=`) as "not provided". */
export const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);

/** Query flag `?x=true|false` → boolean; missing or empty → undefined. */
export const booleanQuerySchema = z.preprocess(
  emptyToUndefined,
  z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
);

export const idSchema = z.string().min(1).max(40);
export const idParamsSchema = z.object({ id: idSchema });

export const monthKeySchema = z.string().regex(MONTH_KEY_REGEX, 'Ay YYYY-MM formatında olmalıdır');
/** Optional time of day for a backdated expense, `HH:mm`. */
export const timeKeySchema = z
  .string()
  .regex(TIME_KEY_REGEX, 'Saatı SS:dd formatında yazın (məsələn, 14:30)');

export const dateKeySchema = z
  .string()
  .refine(isDateKey, { message: 'Tarix YYYY-MM-DD formatında olmalıdır' });
export const hexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Rəng #RRGGBB formatında olmalıdır');
export const timeZoneSchema = z
  .string()
  .refine(isValidTimeZone, { message: 'Saat qurşağı tanınmadı' });
export const isoDateTimeSchema = z.iso.datetime({ offset: true });

/** Machine-readable error codes returned in `{ error: { code, message } }`. */
export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'TOKEN_EXPIRED',
  'INVALID_CREDENTIALS',
  'INVALID_PASSWORD',
  'RESET_LINK_INVALID',
  'EMAIL_TAKEN',
  'SESSION_EXPIRED',
  'REFRESH_INVALID',
  'REFRESH_REUSED',
  'NOT_FOUND',
  'CATEGORY_NAME_TAKEN',
  'CATEGORY_LIMIT_REACHED',
  'CATEGORY_ARCHIVED',
  'CATEGORY_TYPE_MISMATCH',
  'MONTH_OUT_OF_RANGE',
  'STOP_BEFORE_START',
  'MONTHLY_ITEM_LIMIT_REACHED',
  'INVALID_CURSOR',
  'RATE_LIMITED',
  'FUTURE_DATE',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    /** Field path → message, for validation errors. */
    fields: z.record(z.string(), z.string()).optional(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
