import fp from 'fastify-plugin';
import type { FastifyRequest } from 'fastify';
import { ACCESS_COOKIE } from '../lib/auth-config.ts';
import { Errors } from '../lib/errors.ts';
import { verifyAccessToken } from '../lib/jwt.ts';

interface AuthPluginOptions {
  secret: string;
  now: () => Date;
}

/** Adds `app.authenticate`, a preHandler that sets `request.userId` from the access cookie. */
export default fp<AuthPluginOptions>(async (app, { secret, now }) => {
  app.decorateRequest('userId', '');
  app.decorate('authenticate', async (request: FastifyRequest) => {
    const token = request.cookies[ACCESS_COOKIE];
    if (!token) throw Errors.unauthorized();
    const result = verifyAccessToken(token, secret, now());
    if (!result.ok)
      throw result.reason === 'expired' ? Errors.tokenExpired() : Errors.unauthorized();
    request.userId = result.userId;
  });
});
