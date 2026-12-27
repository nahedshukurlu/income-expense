import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  authResponseSchema,
  deleteMeBodySchema,
  forgotPasswordBodySchema,
  loginBodySchema,
  okResponseSchema,
  registerBodySchema,
  resetPasswordBodySchema,
  updateMeBodySchema,
  userSchema,
} from '@expense/shared';
import { REFRESH_COOKIE } from '../../lib/auth-config.ts';
import { clearAuthCookies, setAuthCookies } from '../../lib/cookies.ts';
import { AppError } from '../../lib/errors.ts';
import type { PasswordResetService } from './password-reset.ts';
import type { AuthService } from './service.ts';

interface AuthRouteOptions {
  service: AuthService;
  passwordReset: PasswordResetService;
  secureCookies: boolean;
  now: () => Date;
  /** Max requests per minute per client IP for login/register. */
  authRateLimit: number;
}

export async function authRoutes(app: FastifyInstance, opts: AuthRouteOptions) {
  const { service, passwordReset, secureCookies, now, authRateLimit } = opts;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const strictLimit = { rateLimit: { max: authRateLimit, timeWindow: '1 minute' } };
  // Refresh is called often (every 15 min per tab, plus retries) → looser limit.
  const refreshLimit = { rateLimit: { max: authRateLimit * 6, timeWindow: '1 minute' } };

  r.post(
    '/auth/register',
    {
      config: strictLimit,
      schema: { body: registerBodySchema, response: { 201: authResponseSchema } },
    },
    async (request, reply) => {
      const { user, tokens } = await service.register(request.body);
      setAuthCookies(reply, tokens, secureCookies, now());
      return reply.status(201).send({ user });
    },
  );

  r.post(
    '/auth/login',
    {
      config: strictLimit,
      schema: { body: loginBodySchema, response: { 200: authResponseSchema } },
    },
    async (request, reply) => {
      const { user, tokens } = await service.login(request.body);
      setAuthCookies(reply, tokens, secureCookies, now());
      return { user };
    },
  );

  r.post(
    '/auth/forgot-password',
    {
      config: strictLimit,
      schema: { body: forgotPasswordBodySchema, response: { 200: okResponseSchema } },
    },
    async (request) => {
      await passwordReset.request(request.body);
      return { ok: true as const };
    },
  );

  r.post(
    '/auth/reset-password',
    {
      config: strictLimit,
      schema: { body: resetPasswordBodySchema, response: { 200: okResponseSchema } },
    },
    async (request, reply) => {
      await passwordReset.reset(request.body);
      clearAuthCookies(reply, secureCookies);
      return { ok: true as const };
    },
  );

  r.post(
    '/auth/refresh',
    { config: refreshLimit, schema: { response: { 200: authResponseSchema } } },
    async (request, reply) => {
      try {
        const { user, tokens } = await service.refresh(request.cookies[REFRESH_COOKIE]);
        setAuthCookies(reply, tokens, secureCookies, now());
        return { user };
      } catch (err) {
        // A dead session: make sure the browser drops its cookies too.
        // (Not for REFRESH_INVALID inside the grace window — the cookie may already hold a newer token.)
        if (err instanceof AppError && err.code !== 'REFRESH_INVALID')
          clearAuthCookies(reply, secureCookies);
        throw err;
      }
    },
  );

  r.post(
    '/auth/logout',
    { schema: { response: { 200: okResponseSchema } } },
    async (request, reply) => {
      await service.logout(request.cookies[REFRESH_COOKIE]);
      clearAuthCookies(reply, secureCookies);
      return { ok: true as const };
    },
  );

  r.get(
    '/auth/me',
    { preHandler: app.authenticate, schema: { response: { 200: userSchema } } },
    async (request) => service.getMe(request.userId),
  );

  r.patch(
    '/auth/me',
    {
      preHandler: app.authenticate,
      schema: { body: updateMeBodySchema, response: { 200: userSchema } },
    },
    async (request) => service.updateMe(request.userId, request.body),
  );

  // Permanent account deletion, confirmed with the current password.
  r.delete(
    '/auth/me',
    {
      preHandler: app.authenticate,
      config: strictLimit,
      schema: { body: deleteMeBodySchema, response: { 204: z.null() } },
    },
    async (request, reply) => {
      await service.deleteAccount(request.userId, request.body);
      clearAuthCookies(reply, secureCookies);
      return reply.status(204).send(null);
    },
  );
}
