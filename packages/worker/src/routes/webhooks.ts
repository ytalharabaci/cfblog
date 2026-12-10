import { createWebhookInputSchema } from '@cfblog/core';
import { Hono } from 'hono';
import type { AppEnv } from '../http/context.ts';
import { validate } from '../http/validate.ts';

export const webhookRoutes = new Hono<AppEnv>()
  .get('/', async (c) => c.json({ items: await c.var.container.webhooks.list() }))
  .post('/', validate('json', createWebhookInputSchema), async (c) =>
    c.json(await c.var.container.webhooks.create(c.req.valid('json').url), 201),
  )
  .post('/:id/test', async (c) => {
    await c.var.container.webhooks.test(c.req.param('id'));
    return c.body(null, 204);
  })
  .delete('/:id', async (c) => {
    await c.var.container.webhooks.delete(c.req.param('id'));
    return c.body(null, 204);
  });
