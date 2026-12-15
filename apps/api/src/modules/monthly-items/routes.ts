import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  createMonthlyItemBodySchema,
  idParamsSchema,
  listMonthlyItemsQuerySchema,
  monthBodySchema,
  monthlyItemListSchema,
  monthlyItemMonthListSchema,
  monthlyItemSchema,
  setMonthlyAmountBodySchema,
  updateMonthlyItemBodySchema,
} from '@expense/shared';
import type { MonthlyItemService } from './service.ts';

export async function monthlyItemRoutes(
  app: FastifyInstance,
  { service, now }: { service: MonthlyItemService; now: () => Date },
) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  app.addHook('preHandler', app.authenticate);

  // Without ?month: every item with its history. With ?month: the items of that month.
  r.get(
    '/monthly-items',
    {
      schema: {
        querystring: listMonthlyItemsQuerySchema,
        response: { 200: z.union([monthlyItemMonthListSchema, monthlyItemListSchema]) },
      },
    },
    async (request) => {
      const { month } = request.query;
      return month
        ? { month, items: await service.listForMonth(request.userId, month) }
        : { items: await service.list(request.userId) };
    },
  );

  r.get('/monthly-items/export.csv', async (request, reply) => {
    const csv = await service.exportCsv(request.userId);
    const date = now().toISOString().slice(0, 10);
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="ayliq-${date}.csv"`)
      .send(csv);
  });

  r.post(
    '/monthly-items',
    { schema: { body: createMonthlyItemBodySchema, response: { 201: monthlyItemSchema } } },
    async (request, reply) =>
      reply.status(201).send(await service.create(request.userId, request.body)),
  );

  r.patch(
    '/monthly-items/:id',
    {
      schema: {
        params: idParamsSchema,
        body: updateMonthlyItemBodySchema,
        response: { 200: monthlyItemSchema },
      },
    },
    async (request) => service.update(request.userId, request.params.id, request.body),
  );

  r.post(
    '/monthly-items/:id/amount',
    {
      schema: {
        params: idParamsSchema,
        body: setMonthlyAmountBodySchema,
        response: { 200: monthlyItemSchema },
      },
    },
    async (request) => service.setAmount(request.userId, request.params.id, request.body),
  );

  const monthAction = {
    params: idParamsSchema,
    body: monthBodySchema,
    response: { 200: monthlyItemSchema },
  };

  r.post('/monthly-items/:id/skip', { schema: monthAction }, async (request) =>
    service.skip(request.userId, request.params.id, request.body.month),
  );

  r.delete('/monthly-items/:id/skip', { schema: monthAction }, async (request) =>
    service.unskip(request.userId, request.params.id, request.body.month),
  );

  r.post('/monthly-items/:id/stop', { schema: monthAction }, async (request) =>
    service.stop(request.userId, request.params.id, request.body.month),
  );

  r.delete(
    '/monthly-items/:id',
    { schema: { params: idParamsSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await service.remove(request.userId, request.params.id);
      return reply.status(204).send(null);
    },
  );
}
