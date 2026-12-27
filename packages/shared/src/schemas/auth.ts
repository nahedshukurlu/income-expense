import { z } from 'zod';
import { isoDateTimeSchema, timeZoneSchema } from './common';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);
export const userNameSchema = z.string().trim().min(1).max(80);

export const registerBodySchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: userNameSchema,
});
export type RegisterBody = z.infer<typeof registerBodySchema>;

export const loginBodySchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});
export type LoginBody = z.infer<typeof loginBodySchema>;

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  currency: z.string(),
  timezone: z.string(),
  createdAt: isoDateTimeSchema,
});
export type User = z.infer<typeof userSchema>;

export const authResponseSchema = z.object({ user: userSchema });
export type AuthResponse = z.infer<typeof authResponseSchema>;

export const updateMeBodySchema = z
  .object({ name: userNameSchema.optional(), timezone: timeZoneSchema.optional() })
  .refine((v) => v.name !== undefined || v.timezone !== undefined, {
    message: 'Ən azı bir sahə göndərilməlidir',
  });
export type UpdateMeBody = z.infer<typeof updateMeBodySchema>;

/** DELETE /auth/me: the current password confirms permanent account deletion. */
export const deleteMeBodySchema = z.object({
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});
export type DeleteMeBody = z.infer<typeof deleteMeBodySchema>;

export const forgotPasswordBodySchema = z.object({
  email: emailSchema,
  /** Language of the email. */
  locale: z.enum(['az', 'en', 'ru']).default('az'),
});
export type ForgotPasswordBody = z.infer<typeof forgotPasswordBodySchema>;

export const resetPasswordBodySchema = z.object({
  /** From the emailed link. */
  token: z.string().min(1).max(200),
  password: passwordSchema,
});
export type ResetPasswordBody = z.infer<typeof resetPasswordBodySchema>;

export const okResponseSchema = z.object({ ok: z.literal(true) });
