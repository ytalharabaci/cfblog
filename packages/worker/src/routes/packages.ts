import {
  MAX_PACKAGE_BYTES,
  NotFoundError,
  packageManifestSchema,
  packageNameSchema,
  packageVersionSchema,
} from '@cfblog/core';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../http/context.ts';
import { streamBody } from '../http/stream-body.ts';
import { validate } from '../http/validate.ts';

const paramsSchema = z.object({ name: packageNameSchema, version: packageVersionSchema });

export const packageRoutes = new Hono<AppEnv>()
  .get('/', async (c) => c.json({ items: await c.var.container.packages.list() }))
  .post('/', validate('json', packageManifestSchema), async (c) =>
    c.json(await c.var.container.packages.create(c.req.valid('json')), 201),
  )
  .get('/:name/:version/file', validate('param', paramsSchema), async (c) => {
    const { name, version } = c.req.valid('param');
    const object = await c.var.container.packageFiles.read(name, version);
    if (!object) throw new NotFoundError('Paket bulunamadı.');
    return c.body(object.body, 200, {
      'Content-Type': 'application/zip',
      'X-Content-Type-Options': 'nosniff',
    });
  })
  .put('/:name/:version/file', validate('param', paramsSchema), async (c) => {
    const { name, version } = c.req.valid('param');
    await c.var.container.packages.assertNew(name, version);
    await c.var.container.packageFiles.write(name, version, streamBody(c, MAX_PACKAGE_BYTES));
    return c.body(null, 204);
  })
  .delete('/:name/:version', validate('param', paramsSchema), async (c) => {
    const { name, version } = c.req.valid('param');
    await c.var.container.packages.delete(name, version);
    return c.body(null, 204);
  });
