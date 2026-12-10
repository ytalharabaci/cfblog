import { commentStatusSchema } from '@cfblog/core';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../http/context.ts';
import { validate } from '../http/validate.ts';

const listQuerySchema = z.object({
  status: commentStatusSchema,
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(200).optional(),
});
const statusSchema = z.object({ status: commentStatusSchema });

export const commentRoutes = new Hono<AppEnv>()
  .get('/', validate('query', listQuerySchema), async (c) =>
    c.json(await c.var.container.moderation.list(c.req.valid('query'))),
  )
  .patch('/:id', validate('json', statusSchema), async (c) => {
    await c.var.container.moderation.setStatus(c.req.param('id'), c.req.valid('json').status);
    return c.body(null, 204);
  })
  .delete('/:id', async (c) => {
    await c.var.container.moderation.remove(c.req.param('id'));
    return c.body(null, 204);
  });
