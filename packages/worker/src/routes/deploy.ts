import {
  ConflictError,
  finalizeDeployInputSchema,
  NotFoundError,
  releaseIdSchema,
  scheduleVersionInputSchema,
  updateInputSchema,
  ValidationError,
} from '@cfblog/core';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../http/context.ts';
import { streamBody } from '../http/stream-body.ts';
import { validate } from '../http/validate.ts';

const MB = 1024 * 1024;
const MAX_MANIFEST_BYTES = 10 * MB;
const MAX_UPLOAD_BYTES = 90 * MB;

const MAX_BUNDLE_BYTES = 10 * MB;

const releaseParamSchema = z.object({ id: releaseIdSchema });
const idSchema = z.object({ id: z.uuid() });
const uploadHeadersSchema = z.object({
  token: z
    .string()
    .max(10_000)
    .regex(/^[\w.-]+$/),
  contentType: z.string().regex(/^multipart\/form-data; ?boundary=[\w'()+,./:=?-]+$/i),
});

/** Yanıtın gövdesini olduğu gibi geçirir; başlıkları geçirmez. */
function relay(response: Response): Response {
  return new Response(response.body, { headers: { 'Content-Type': 'application/json' } });
}

/** Gövdeler Worker'da çözülmez, yalnızca akıtılır: CPU süresi 10 ms ile sınırlıdır. */
export const deployRoutes = new Hono<AppEnv>()
  .get('/base', async (c) => c.json(await c.var.container.deploys.base()))
  .get('/setup', async (c) => c.json(await c.var.container.deploys.setup()))
  .get('/manifests/:id', validate('param', idSchema), async (c) => {
    const object = await c.var.container.system.readManifest(c.req.valid('param').id);
    if (!object) throw new NotFoundError('Yayının dosya listesi bulunamadı.');
    return c.body(object.body, 200, { 'Content-Type': 'application/json' });
  })
  .put('/manifests/:id', validate('param', idSchema), async (c) => {
    const body = streamBody(c, MAX_MANIFEST_BYTES);
    await c.var.container.system.writeManifest(c.req.valid('param').id, body);
    return c.body(null, 204);
  })
  .put('/bundles/:id', validate('param', releaseParamSchema), async (c) => {
    const { id } = c.req.valid('param');
    const { system } = c.var.container;
    // Kurulu sürümün paketi değiştirilemez.
    if ((await system.current())?.id === id) throw new ConflictError('cfblog zaten güncel.');
    await system.writeBundle(id, streamBody(c, MAX_BUNDLE_BYTES));
    return c.body(null, 204);
  })
  .post('/update', validate('json', updateInputSchema), async (c) => {
    await c.var.container.deploys.update(c.req.valid('json'));
    return c.body(null, 204);
  })
  .post('/session', async (c) =>
    relay(await c.var.container.gateway.openSession(streamBody(c, MAX_MANIFEST_BYTES))),
  )
  .post('/upload', async (c) => {
    const headers = uploadHeadersSchema.safeParse({
      token: c.req.header('X-Upload-Token'),
      contentType: c.req.header('Content-Type'),
    });
    if (!headers.success) throw new ValidationError('Yükleme isteği geçersiz.');
    const { token, contentType } = headers.data;
    const body = streamBody(c, MAX_UPLOAD_BYTES);
    return relay(await c.var.container.gateway.uploadFiles(token, contentType, body));
  })
  .get('/schedule', async (c) => c.json({ items: await c.var.container.schedule.status() }))
  .post('/schedule', validate('json', scheduleVersionInputSchema), async (c) => {
    await c.var.container.schedule.add(c.req.valid('json'));
    return c.body(null, 204);
  })
  .delete('/schedule', async (c) => {
    await c.var.container.schedule.clear();
    return c.body(null, 204);
  })
  .post('/finalize', validate('json', finalizeDeployInputSchema), async (c) => {
    const input = c.req.valid('json');
    await c.var.container.deploys.finalize(input);
    return c.json({ deployId: input.deployId, filesChanged: input.filesChanged });
  });
