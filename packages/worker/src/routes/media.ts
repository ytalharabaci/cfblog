import {
  createMediaInputSchema,
  isMediaFileKey,
  MAX_MEDIA_BYTES,
  MEDIA_MIME,
  mediaSchema,
  NotFoundError,
  ValidationError,
} from '@cfblog/core';
import { type Context, Hono } from 'hono';
import type { AppEnv } from '../http/context.ts';
import { streamBody } from '../http/stream-body.ts';
import { validate } from '../http/validate.ts';

const updateSchema = mediaSchema.pick({ alt: true });

/** `/files/media/2026/12/<kimlik>-480.webp` */
function fileKey(c: Context): string {
  const key = c.req.path.split('/files/')[1] ?? '';
  if (!isMediaFileKey(key)) throw new ValidationError('Geçersiz görsel yolu.');
  return key;
}

export const mediaRoutes = new Hono<AppEnv>()
  .post('/', validate('json', createMediaInputSchema), async (c) =>
    c.json(await c.var.container.media.create(c.req.valid('json')), 201),
  )
  .get('/files/*', async (c) => {
    const object = await c.var.container.mediaFiles.read(fileKey(c));
    if (!object) throw new NotFoundError('Görsel bulunamadı.');
    return c.body(object.body, 200, {
      'Content-Type': MEDIA_MIME,
      'X-Content-Type-Options': 'nosniff',
    });
  })
  .put('/files/*', async (c) => {
    if (c.req.header('Content-Type') !== MEDIA_MIME) {
      throw new ValidationError('Yalnızca WebP görsel yüklenebilir.');
    }
    await c.var.container.mediaFiles.write(fileKey(c), streamBody(c, MAX_MEDIA_BYTES));
    return c.body(null, 204);
  })
  .patch('/:id', validate('json', updateSchema), async (c) =>
    c.json(await c.var.container.media.updateAlt(c.req.param('id'), c.req.valid('json').alt)),
  )
  .delete('/:id', async (c) => {
    await c.var.container.media.delete(c.req.param('id'));
    return c.body(null, 204);
  });
