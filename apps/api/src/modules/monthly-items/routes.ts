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
    request.server.posthog?.capture({
      event: 'data_exported',
      properties: { dataset: 'monthly_items', format: 'csv' },
    });
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="ayliq-${date}.csv"`)
      .send(csv);
  });

  r.post(
    '/monthly-items',
    { schema: { body: createMonthlyItemBodySchema, response: { 201: monthlyItemSchema } } },
    async (request, reply) => {
      const item = await service.create(request.userId, request.body);
      request.server.posthog?.capture({
        event: 'monthly_item_created',
        properties: {
          monthly_item_id: item.id,
          category_id: item.categoryId,
          item_type: item.type,
          is_essential: item.isEssential,
          is_recurring: item.isRecurring,
        },
      });
      return reply.status(201).send(item);
    },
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
    async (request) => {
      const item = await service.setAmount(request.userId, request.params.id, request.body);
      request.server.posthog?.capture({
        event: 'monthly_item_amount_changed',
        properties: { monthly_item_id: item.id, item_type: item.type, scope: request.body.scope },
      });
      return item;
    },
  );

  const monthAction = {
    params: idParamsSchema,
    body: monthBodySchema,
    response: { 200: monthlyItemSchema },
  };

  r.post('/monthly-items/:id/skip', { schema: monthAction }, async (request) => {
    const item = await service.skip(request.userId, request.params.id, request.body.month);
    request.server.posthog?.capture({
      event: 'monthly_item_skipped',
      properties: { monthly_item_id: item.id, item_type: item.type, month: request.body.month },
    });
    return item;
  });

  r.delete('/monthly-items/:id/skip', { schema: monthAction }, async (request) =>
    service.unskip(request.userId, request.params.id, request.body.month),
  );

  r.post('/monthly-items/:id/stop', { schema: monthAction }, async (request) => {
    const item = await service.stop(request.userId, request.params.id, request.body.month);
    request.server.posthog?.capture({
      event: 'monthly_item_stopped',
      properties: { monthly_item_id: item.id, item_type: item.type, month: request.body.month },
    });
    return item;
  });

  r.delete(
    '/monthly-items/:id',
    { schema: { params: idParamsSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await service.remove(request.userId, request.params.id);
      request.server.posthog?.capture({
        event: 'monthly_item_deleted',
        properties: { monthly_item_id: request.params.id },
      });
      return reply.status(204).send(null);
    },
  );
}
