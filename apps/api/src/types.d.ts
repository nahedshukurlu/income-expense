import 'fastify';
import type { PostHog } from 'posthog-node';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by the `authenticate` preHandler. */
    userId: string;
  }
  interface FastifyInstance {
    /** Null when PostHog is not configured. */
    posthog: PostHog | null;
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}
