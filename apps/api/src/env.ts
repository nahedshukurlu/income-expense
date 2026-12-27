import { z } from 'zod';
import { emailSchema } from '@expense/shared';

const trustProxySchema = z
  .string()
  .default('false')
  .transform((v): boolean | string[] | ((address: string, hop: number) => boolean) => {
    if (v === 'true') return true;
    if (v === 'false' || v === '') return false;
    if (/^\d+$/.test(v)) {
      // Trust exactly N proxy hops (X-Forwarded-For is read right-to-left).
      const hops = Number(v);
      return (_address, hop) => hop < hops;
    }
    return v.split(',').map((s) => s.trim());
  });

/** Optional; without ADMIN_EMAIL and this hash the admin API doesn't exist. */
const argon2HashSchema = z
  .string()
  .transform((v) => v || undefined)
  .refine((v) => !v || v.startsWith('$argon2id$'), 'must be an argon2id hash (see README)')
  .optional();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.url(),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default('0.0.0.0'),
  WEB_ORIGIN: z
    .string()
    .default('http://localhost:3000')
    .transform((v) => v.split(',').map((s) => s.trim())),
  TRUST_PROXY: trustProxySchema,
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ADMIN_EMAIL: z.preprocess((v) => v || undefined, emailSchema.optional()),
  ADMIN_PASSWORD_HASH: argon2HashSchema,
  // Optional; without both, password reset emails can't be sent.
  BREVO_API_KEY: z.string().optional(),
  MAIL_FROM: z.preprocess((v) => v || undefined, emailSchema.optional()),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment variables:\n${issues.join('\n')}`);
  }
  return result.data;
}
