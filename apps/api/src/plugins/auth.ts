import fp from 'fastify-plugin';
import type { FastifyRequest } from 'fastify';
import { ACCESS_COOKIE } from '../lib/auth-config.ts';
import { Errors } from '../lib/errors.ts';
import { verifyAccessToken } from '../lib/jwt.ts';

interface AuthPluginOptions {
  secret: string;
  now: () => Date;
}

/** A client-supplied PostHog tracing header: analytics context only, never authentication. */
function tracingHeader(request: FastifyRequest, name: string): string | undefined {
  const value = request.headers[name];
  return typeof value === 'string' && value.length > 0 && value.length <= 200 ? value : undefined;
}

/**
 * Adds `app.authenticate`, a preHandler that sets `request.userId` from the access cookie,
 * and runs each request inside a PostHog context carrying the same identity.
 */
export default fp<AuthPluginOptions>(async (app, { secret, now }) => {
  app.decorateRequest('userId', '');

  // preValidation runs after body parsing, which would otherwise drop the async context.
  app.addHook('preValidation', (request, _reply, done) => {
    if (!app.posthog) return done();
    const token = request.cookies[ACCESS_COOKIE];
    const result = token ? verifyAccessToken(token, secret, now()) : undefined;
    const distinctId = result?.ok
      ? result.userId
      : tracingHeader(request, 'x-posthog-distinct-id');
    const sessionId = tracingHeader(request, 'x-posthog-session-id');
    app.posthog.withContext({ distinctId, sessionId }, done);
  });

  app.decorate('authenticate', async (request: FastifyRequest) => {
    const token = request.cookies[ACCESS_COOKIE];
    if (!token) throw Errors.unauthorized();
    const result = verifyAccessToken(token, secret, now());
    if (!result.ok)
      throw result.reason === 'expired' ? Errors.tokenExpired() : Errors.unauthorized();
    request.userId = result.userId;
  });
});
