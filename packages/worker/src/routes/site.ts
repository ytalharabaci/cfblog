import { siteSettingsSchema } from '@cfblog/core';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../http/context.ts';
import { validate } from '../http/validate.ts';

const JSON_TYPE = { 'Content-Type': 'application/json' };
const pageQuerySchema = z.object({ after: z.string().max(100).default('') });
const postsQuerySchema = pageQuerySchema.extend({ scheduled: z.stringbool().default(false) });

export const siteRoutes = new Hono<AppEnv>()
  .get('/settings', async (c) => c.json(await c.var.container.settings.get()))
  .put('/settings', validate('json', siteSettingsSchema), async (c) => {
    const settings = c.req.valid('json');
    await c.var.container.settings.save(settings);
    return c.json(settings);
  })
  .get('/data', async (c) => {
    const { settings, terms, siteExport } = c.var.container;
    const [site, termList, media, redirects] = await Promise.all([
      settings.get(),
      terms.list(),
      siteExport.media(),
      siteExport.redirects(),
    ]);
    return c.body(
      `{"settings":${JSON.stringify(site)},"terms":${JSON.stringify(termList)},` +
        `"media":${media},"redirects":${redirects}}`,
      200,
      JSON_TYPE,
    );
  })
  .get('/posts', validate('query', postsQuerySchema), async (c) => {
    const { after, scheduled } = c.req.valid('query');
    const { siteExport } = c.var.container;
    return c.body(await siteExport.posts(after, scheduled), 200, JSON_TYPE);
  })
  .get('/comments', validate('query', pageQuerySchema), async (c) =>
    c.body(
      await c.var.container.siteExport.approvedComments(c.req.valid('query').after),
      200,
      JSON_TYPE,
    ),
  );
