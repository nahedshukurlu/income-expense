import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  createTransactionBodySchema,
  idParamsSchema,
  listTransactionsQuerySchema,
  transactionPageSchema,
  transactionSchema,
  updateTransactionBodySchema,
} from '@expense/shared';
import type { TransactionService } from './service.ts';

export async function transactionRoutes(
  app: FastifyInstance,
  { service, now }: { service: TransactionService; now: () => Date },
) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  app.addHook('preHandler', app.authenticate);

  r.get(
    '/transactions',
    {
      schema: {
        querystring: listTransactionsQuerySchema,
        response: { 200: transactionPageSchema },
      },
    },
    async (request) => service.list(request.userId, request.query),
  );

  r.get('/transactions/export.csv', async (request, reply) => {
    const csv = await service.exportCsv(request.userId);
    const date = now().toISOString().slice(0, 10);
    request.server.posthog?.capture({
      event: 'data_exported',
      properties: { dataset: 'transactions', format: 'csv' },
    });
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="xercler-${date}.csv"`)
      .send(csv);
  });

  r.post(
    '/transactions',
    { schema: { body: createTransactionBodySchema, response: { 201: transactionSchema } } },
    async (request, reply) => {
      const transaction = await service.create(request.userId, request.body);
      request.server.posthog?.capture({
        event: 'transaction_created',
        properties: {
          transaction_id: transaction.id,
          category_id: transaction.categoryId,
          has_description: Boolean(transaction.description),
        },
      });
      return reply.status(201).send(transaction);
    },
  );

  r.patch(
    '/transactions/:id',
    {
      schema: {
        params: idParamsSchema,
        body: updateTransactionBodySchema,
        response: { 200: transactionSchema },
      },
    },
    async (request) => {
      const transaction = await service.update(request.userId, request.params.id, request.body);
      request.server.posthog?.capture({
        event: 'transaction_updated',
        properties: {
          transaction_id: transaction.id,
          category_id: transaction.categoryId,
          updated_fields: Object.keys(request.body),
        },
      });
      return transaction;
    },
  );

  r.delete(
    '/transactions/:id',
    { schema: { params: idParamsSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await service.remove(request.userId, request.params.id);
      request.server.posthog?.capture({
        event: 'transaction_deleted',
        properties: { transaction_id: request.params.id },
      });
      return reply.status(204).send(null);
    },
  );
}
