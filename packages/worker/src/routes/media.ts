import {
  createMediaInputSchema,
  MAX_MEDIA_BYTES,
  mediaFileMime,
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
function fileOf(c: Context): { readonly key: string; readonly mime: string } {
  const key = c.req.path.split('/files/')[1] ?? '';
  const mime = mediaFileMime(key);
  if (mime === null) throw new ValidationError('Geçersiz görsel yolu.');
  return { key, mime };
}

export const mediaRoutes = new Hono<AppEnv>()
  .post('/', validate('json', createMediaInputSchema), async (c) =>
    c.json(await c.var.container.media.create(c.req.valid('json')), 201),
  )
  .get('/files/*', async (c) => {
    const { key, mime } = fileOf(c);
    const object = await c.var.container.mediaFiles.read(key);
    if (!object) throw new NotFoundError('Görsel bulunamadı.');
    return c.body(object.body, 200, {
      'Content-Type': mime,
      'X-Content-Type-Options': 'nosniff',
    });
  })
  .put('/files/*', async (c) => {
    const { key, mime } = fileOf(c);
    if (c.req.header('Content-Type') !== mime) {
      throw new ValidationError('Görselin türü dosya adına uymuyor.');
    }
    await c.var.container.mediaFiles.write(key, streamBody(c, MAX_MEDIA_BYTES));
    return c.body(null, 204);
  })
  .patch('/:id', validate('json', updateSchema), async (c) =>
    c.json(await c.var.container.media.updateAlt(c.req.param('id'), c.req.valid('json').alt)),
  )
  .delete('/:id', async (c) => {
    await c.var.container.media.delete(c.req.param('id'));
    return c.body(null, 204);
  });
