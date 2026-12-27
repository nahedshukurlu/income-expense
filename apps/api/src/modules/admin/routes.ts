import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  adminDeleteUserBodySchema,
  adminLoginBodySchema,
  adminUserDetailSchema,
  adminUserListSchema,
  adminUsersQuerySchema,
  idParamsSchema,
  okResponseSchema,
} from '@expense/shared';
import {
  ADMIN_COOKIE,
  ADMIN_COOKIE_PATH,
  ADMIN_SESSION_TTL_SECONDS,
} from '../../lib/auth-config.ts';
import type { AdminService } from './service.ts';

interface AdminRouteOptions {
  service: AdminService;
  secureCookies: boolean;
  /** Max login attempts per minute per client IP. */
  loginRateLimit: number;
}

/** Only registered when the admin credentials are configured (see app.ts). */
export async function adminRoutes(app: FastifyInstance, opts: AdminRouteOptions) {
  const { service, secureCookies, loginRateLimit } = opts;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const cookieOptions = {
    httpOnly: true,
    secure: secureCookies,
    sameSite: 'strict',
    path: ADMIN_COOKIE_PATH,
  } as const;

  // Runs before validation, so nothing about the endpoints leaks without a session.
  const requireAdmin = async (request: FastifyRequest) =>
    service.assertSession(request.cookies[ADMIN_COOKIE]);

  r.post(
    '/admin/login',
    {
      config: { rateLimit: { max: loginRateLimit, timeWindow: '1 minute' } },
      schema: { body: adminLoginBodySchema, response: { 200: okResponseSchema } },
    },
    async (request, reply) => {
      const token = await service.login(request.body);
      reply.setCookie(ADMIN_COOKIE, token, { ...cookieOptions, maxAge: ADMIN_SESSION_TTL_SECONDS });
      return { ok: true as const };
    },
  );

  r.post(
    '/admin/logout',
    { schema: { response: { 200: okResponseSchema } } },
    async (_request, reply) => {
      reply.clearCookie(ADMIN_COOKIE, cookieOptions);
      return { ok: true as const };
    },
  );

  r.get(
    '/admin/users',
    {
      onRequest: requireAdmin,
      schema: { querystring: adminUsersQuerySchema, response: { 200: adminUserListSchema } },
    },
    async (request) => service.listUsers(request.query),
  );

  r.get(
    '/admin/users/:id',
    {
      onRequest: requireAdmin,
      schema: { params: idParamsSchema, response: { 200: adminUserDetailSchema } },
    },
    async (request) => service.userDetail(request.params.id),
  );

  r.delete(
    '/admin/users/:id',
    {
      onRequest: requireAdmin,
      schema: {
        params: idParamsSchema,
        body: adminDeleteUserBodySchema,
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      await service.deleteUser(request.params.id, request.body);
      request.log.info({ userId: request.params.id }, 'user deleted by admin');
      return reply.status(204).send(null);
    },
  );
}
