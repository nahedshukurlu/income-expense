import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  authResponseSchema,
  deleteMeBodySchema,
  loginBodySchema,
  okResponseSchema,
  registerBodySchema,
  updateMeBodySchema,
  userSchema,
  type User,
} from '@expense/shared';
import { REFRESH_COOKIE } from '../../lib/auth-config.ts';
import { clearAuthCookies, setAuthCookies } from '../../lib/cookies.ts';
import { AppError } from '../../lib/errors.ts';
import type { AuthService } from './service.ts';

interface AuthRouteOptions {
  service: AuthService;
  secureCookies: boolean;
  now: () => Date;
  /** Max requests per minute per client IP for login/register. */
  authRateLimit: number;
}

export async function authRoutes(app: FastifyInstance, opts: AuthRouteOptions) {
  const { service, secureCookies, now, authRateLimit } = opts;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const strictLimit = { rateLimit: { max: authRateLimit, timeWindow: '1 minute' } };
  // Refresh is called often (every 15 min per tab, plus retries) → looser limit.
  const refreshLimit = { rateLimit: { max: authRateLimit * 6, timeWindow: '1 minute' } };

  // Register and login start with no access cookie, so the request context can't know the user.
  const identifyUser = (user: User) =>
    app.posthog?.identify({
      distinctId: user.id,
      properties: { email: user.email, name: user.name },
    });

  r.post(
    '/auth/register',
    {
      config: strictLimit,
      schema: { body: registerBodySchema, response: { 201: authResponseSchema } },
    },
    async (request, reply) => {
      const { user, tokens } = await service.register(request.body);
      setAuthCookies(reply, tokens, secureCookies, now());
      identifyUser(user);
      request.server.posthog?.capture({ distinctId: user.id, event: 'user_registered' });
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
      identifyUser(user);
      request.server.posthog?.capture({ distinctId: user.id, event: 'user_logged_in' });
      return { user };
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
      const userId = await service.logout(request.cookies[REFRESH_COOKIE]);
      clearAuthCookies(reply, secureCookies);
      // No owner means there was no known session to end.
      if (userId) {
        request.server.posthog?.capture({ distinctId: userId, event: 'user_logged_out' });
      }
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
      request.server.posthog?.capture({ event: 'account_deleted' });
      return reply.status(204).send(null);
    },
  );
}
