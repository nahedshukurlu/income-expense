import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  monthParamsSchema,
  monthStatsSchema,
  monthsResponseSchema,
  statsFilterQuerySchema,
  trendQuerySchema,
  trendResponseSchema,
} from '@expense/shared';
import type { StatsService } from './service.ts';

export async function statsRoutes(app: FastifyInstance, { service }: { service: StatsService }) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  app.addHook('preHandler', app.authenticate);

  r.get(
    '/stats/months',
    { schema: { querystring: statsFilterQuerySchema, response: { 200: monthsResponseSchema } } },
    async (request) => ({
      items: await service.months(request.userId, request.query.essential),
    }),
  );

  r.get(
    '/stats/month/:month',
    {
      schema: {
        params: monthParamsSchema,
        querystring: statsFilterQuerySchema,
        response: { 200: monthStatsSchema },
      },
    },
    async (request) => service.month(request.userId, request.params.month, request.query.essential),
  );

  r.get(
    '/stats/trend',
    { schema: { querystring: trendQuerySchema, response: { 200: trendResponseSchema } } },
    async (request) => service.trend(request.userId, request.query.months, request.query.essential),
  );
}
