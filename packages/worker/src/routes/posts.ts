import {
  createPostInputSchema,
  postStatusSchema,
  postTypeSchema,
  updatePostInputSchema,
} from '@cfblog/core';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../http/context.ts';
import { validate } from '../http/validate.ts';

const listQuerySchema = z.object({
  type: postTypeSchema.optional(),
  status: postStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(200).optional(),
});
const versionQuerySchema = z.object({ version: z.coerce.number().int().positive() });

export const postRoutes = new Hono<AppEnv>()
  .get('/', validate('query', listQuerySchema), async (c) =>
    c.json(await c.var.container.posts.list(c.req.valid('query'))),
  )
  .post('/', validate('json', createPostInputSchema), async (c) =>
    c.json(await c.var.container.posts.create(c.req.valid('json')), 201),
  )
  .get('/:id', async (c) => c.json(await c.var.container.posts.get(c.req.param('id'))))
  .put('/:id', validate('json', updatePostInputSchema), async (c) =>
    c.json(await c.var.container.posts.update(c.req.param('id'), c.req.valid('json'))),
  )
  // Kalıcı silmez, çöp kutusuna taşır.
  .delete('/:id', validate('query', versionQuerySchema), async (c) =>
    c.json(await c.var.container.posts.trash(c.req.param('id'), c.req.valid('query').version)),
  )
  .get('/:id/revisions', async (c) =>
    c.json({ items: await c.var.container.posts.listRevisions(c.req.param('id')) }),
  );
