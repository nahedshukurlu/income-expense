import 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by the `authenticate` preHandler. */
    userId: string;
  }
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}
