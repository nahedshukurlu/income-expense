import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from './db.ts';
import type { Env } from './env.ts';
import { AppError, Errors } from './lib/errors.ts';
import { brevoMailer, type SendMail } from './lib/mailer.ts';
import authPlugin from './plugins/auth.ts';
import { adminRoutes } from './modules/admin/routes.ts';
import { AdminService } from './modules/admin/service.ts';
import { authRoutes } from './modules/auth/routes.ts';
import { PasswordResetService } from './modules/auth/password-reset.ts';
import { AuthService } from './modules/auth/service.ts';
import { categoryRoutes } from './modules/categories/routes.ts';
import { CategoryService } from './modules/categories/service.ts';
import { monthlyItemRoutes } from './modules/monthly-items/routes.ts';
import { MonthlyItemService } from './modules/monthly-items/service.ts';
import { transactionRoutes } from './modules/transactions/routes.ts';
import { TransactionService } from './modules/transactions/service.ts';
import { statsRoutes } from './modules/stats/routes.ts';
import { StatsService } from './modules/stats/service.ts';

// Zod's built-in Azerbaijani messages for field-level validation details.
z.config(z.locales.az());

export interface AppDeps {
  env: Env;
  db: Db;
  /** Injectable clock (tests use it to jump past grace periods and expiries). */
  now?: () => Date;
  /** Max login/register attempts per IP per minute. Default 10. */
  authRateLimit?: number;
  /** Replaces the mailer configured in env (tests). */
  sendMail?: SendMail;
}

/** True when Postgres can't be reached (server down, wrong host/port, Prisma P1001/P1002). */
function isDatabaseUnreachable(error: unknown): boolean {
  const e = error as { code?: unknown; cause?: { code?: unknown } } | null;
  const codes = [e?.code, e?.cause?.code];
  return codes.some(
    (c) =>
      typeof c === 'string' &&
      ['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'P1001', 'P1002'].includes(c),
  );
}

function sendError(error: AppError) {
  return {
    error: {
      code: error.code,
      message: error.message,
      ...(error.fields ? { fields: error.fields } : {}),
    },
  };
}

export function buildApp({
  env,
  db,
  now = () => new Date(),
  authRateLimit = 10,
  sendMail,
}: AppDeps): FastifyInstance {
  const isProd = env.NODE_ENV === 'production';
  const app = Fastify({
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: isProd ? 'info' : 'debug',
            redact: ['req.headers.cookie', 'res.headers["set-cookie"]'],
          },
    // Requests arrive through the Next.js rewrite (and the hosting platform's proxy);
    // trusting X-Forwarded-For makes `request.ip` the real client IP.
    trustProxy: env.TRUST_PROXY,
    bodyLimit: 64 * 1024,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send(sendError(error));
    }
    if (hasZodFastifySchemaValidationErrors(error)) {
      const fields: Record<string, string> = {};
      for (const issue of error.validation) {
        const key = issue.instancePath.replace(/^\//, '').replace(/\//g, '.') || '_';
        fields[key] ??= issue.message ?? '';
      }
      return reply.status(400).send(sendError(Errors.validation(fields)));
    }
    if (isResponseSerializationError(error)) {
      request.log.error(
        { err: error, issues: error.cause.issues },
        'response serialization failed',
      );
      return reply.status(500).send(sendError(Errors.internal()));
    }
    if (isDatabaseUnreachable(error)) {
      request.log.error({ err: error }, 'database unreachable');
      return reply.status(503).send(sendError(Errors.databaseUnavailable()));
    }
    const status = error.statusCode ?? 500;
    if (status === 429) return reply.status(429).send(sendError(Errors.rateLimited()));
    if (status >= 400 && status < 500) {
      // Malformed JSON, wrong content type, body too large, …
      return reply
        .status(status)
        .send(sendError(new AppError(status, 'VALIDATION_ERROR', 'Sorğu düzgün deyil.')));
    }
    request.log.error({ err: error }, 'unhandled error');
    return reply.status(500).send(sendError(Errors.internal()));
  });

  app.setNotFoundHandler((_request, reply) =>
    reply.status(404).send(sendError(Errors.routeNotFound())),
  );

  // Private, per-user data: never cache, never sniff.
  app.addHook('onSend', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
  });

  void app.register(cookie);
  void app.register(cors, {
    origin: env.WEB_ORIGIN,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  });
  void app.register(rateLimit, {
    global: false, // only routes that opt in (auth) are limited
    keyGenerator: (request) => request.ip, // real client IP thanks to trustProxy
    errorResponseBuilder: () => Errors.rateLimited(),
  });
  void app.register(authPlugin, { secret: env.JWT_ACCESS_SECRET, now });

  let mailer = sendMail ?? null;
  if (!mailer && env.BREVO_API_KEY && env.MAIL_FROM) {
    mailer = brevoMailer(env.BREVO_API_KEY, env.MAIL_FROM);
  } else if (!mailer && env.NODE_ENV === 'development') {
    // Local development without an email account: the link is in the API's output.
    mailer = async (mail) => app.log.info(`Email to ${mail.to}:\n${mail.text}`);
  }

  const authService = new AuthService(db, env.JWT_ACCESS_SECRET, now);
  const passwordResetService = new PasswordResetService(
    db,
    env.JWT_ACCESS_SECRET,
    now,
    mailer,
    env.WEB_ORIGIN[0]!,
    app.log,
  );
  const categoryService = new CategoryService(db);
  const transactionService = new TransactionService(db, now);
  const monthlyItemService = new MonthlyItemService(db, now);
  const statsService = new StatsService(db, now);
  const adminService =
    env.ADMIN_EMAIL && env.ADMIN_PASSWORD_HASH
      ? new AdminService(
          db,
          { email: env.ADMIN_EMAIL, passwordHash: env.ADMIN_PASSWORD_HASH },
          env.JWT_ACCESS_SECRET,
          now,
        )
      : null;

  void app.register(
    async (api) => {
      api.get('/health', async () => {
        await db.$queryRaw`SELECT 1`;
        return { status: 'ok' };
      });
      await api.register(authRoutes, {
        service: authService,
        passwordReset: passwordResetService,
        secureCookies: isProd,
        now,
        authRateLimit,
      });
      await api.register(categoryRoutes, { service: categoryService });
      await api.register(transactionRoutes, { service: transactionService, now });
      await api.register(monthlyItemRoutes, { service: monthlyItemService, now });
      await api.register(statsRoutes, { service: statsService });
      if (adminService) {
        await api.register(adminRoutes, {
          service: adminService,
          secureCookies: isProd,
          loginRateLimit: Math.ceil(authRateLimit / 2),
        });
      }
    },
    { prefix: '/api/v1' },
  );

  return app;
}
