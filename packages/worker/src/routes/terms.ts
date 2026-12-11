import { createTermInputSchema, termOrderSchema, updateTermInputSchema } from '@cfblog/core';
import { Hono } from 'hono';
import type { AppEnv } from '../http/context.ts';
import { validate } from '../http/validate.ts';

export const termRoutes = new Hono<AppEnv>()
  .get('/', async (c) => c.json({ items: await c.var.container.terms.list() }))
  .post('/', validate('json', createTermInputSchema), async (c) =>
    c.json(await c.var.container.terms.create(c.req.valid('json')), 201),
  )
  .put('/order', validate('json', termOrderSchema), async (c) => {
    await c.var.container.terms.reorder(c.req.valid('json').ids);
    return c.body(null, 204);
  })
  .put('/:id', validate('json', updateTermInputSchema), async (c) =>
    c.json(await c.var.container.terms.update(c.req.param('id'), c.req.valid('json'))),
  )
  .delete('/:id', async (c) => {
    await c.var.container.terms.delete(c.req.param('id'));
    return c.body(null, 204);
  });
