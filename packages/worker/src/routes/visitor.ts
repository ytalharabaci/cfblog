import {
  createCommentInputSchema,
  editCommentInputSchema,
  ForbiddenError,
  hitInputSchema,
  likeInputSchema,
} from '@cfblog/core';
import { Hono } from 'hono';
import { recordHit } from '../adapters/analytics.ts';
import { visitorOf } from '../http/client.ts';
import type { VisitorEnv } from '../http/context.ts';
import { validate } from '../http/validate.ts';

const CACHE_SECONDS = 60;

/** Ziyaretçi uçları. Girişsizdir; yanıtlar kişiye özel bilgi içermez. */
export const visitorRoutes = new Hono<VisitorEnv>()
  .post('/hit', validate('json', hitInputSchema), async (c) => {
    const { postId, since, referrer } = c.req.valid('json');
    const key = new URL(`/api/hit/${encodeURIComponent(postId)}?since=${since}`, c.req.url);
    let response = await caches.default.match(key);
    if (!response) {
      const body = await c.var.interactions.hit(postId, since);
      response = Response.json(body, {
        headers: { 'Cache-Control': `max-age=${CACHE_SECONDS}` },
      });
      c.executionCtx.waitUntil(caches.default.put(key, response.clone()));
    }
    // Yazının var olduğu artık biliniyor; uydurma kimlikler istatistiğe girmez.
    recordHit(c.env.ANALYTICS, {
      postId,
      referrer,
      country: c.req.header('CF-IPCountry') ?? '',
      userAgent: visitorOf(c).userAgent,
    });
    return new Response(response.body, { headers: { 'Content-Type': 'application/json' } });
  })
  .post('/like', validate('json', likeInputSchema), async (c) => {
    const { postId, turnstileToken } = c.req.valid('json');
    const likes = await c.var.interactions.like(postId, turnstileToken, visitorOf(c));
    return c.json({ likes });
  })
  .post('/comments', validate('json', createCommentInputSchema), async (c) =>
    c.json(await c.var.interactions.comment(c.req.valid('json'), visitorOf(c).ip), 201),
  )
  .patch('/comments/:id', validate('json', editCommentInputSchema), async (c) => {
    const { content } = c.req.valid('json');
    const key = editKey(c.req.header('X-Edit-Key'));
    await c.var.interactions.editComment(c.req.param('id'), key, content);
    return c.body(null, 204);
  })
  .delete('/comments/:id', async (c) => {
    const key = editKey(c.req.header('X-Edit-Key'));
    await c.var.interactions.deleteComment(c.req.param('id'), key);
    return c.body(null, 204);
  });

function editKey(value: string | undefined): string {
  if (!value || value.length > 100) throw new ForbiddenError('Bu yorum sizin değil.');
  return value;
}
