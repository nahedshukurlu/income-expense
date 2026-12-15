import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  categoryListSchema,
  categorySchema,
  createCategoryBodySchema,
  deleteCategoryResponseSchema,
  idParamsSchema,
  updateCategoryBodySchema,
} from '@expense/shared';
import type { CategoryService } from './service.ts';

export async function categoryRoutes(
  app: FastifyInstance,
  { service }: { service: CategoryService },
) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  app.addHook('preHandler', app.authenticate);

  r.get('/categories', { schema: { response: { 200: categoryListSchema } } }, async (request) => ({
    items: await service.list(request.userId),
  }));

  r.post(
    '/categories',
    { schema: { body: createCategoryBodySchema, response: { 201: categorySchema } } },
    async (request, reply) =>
      reply.status(201).send(await service.create(request.userId, request.body)),
  );

  r.patch(
    '/categories/:id',
    {
      schema: {
        params: idParamsSchema,
        body: updateCategoryBodySchema,
        response: { 200: categorySchema },
      },
    },
    async (request) => service.update(request.userId, request.params.id, request.body),
  );

  r.delete(
    '/categories/:id',
    { schema: { params: idParamsSchema, response: { 200: deleteCategoryResponseSchema } } },
    async (request) => service.remove(request.userId, request.params.id),
  );
}
