import { ForbiddenError } from '@cfblog/core';
import { defineMiddleware } from 'hono/handler';

/**
 * Access oturumu çerezle taşınır; başka bir sitenin sahip adına istek göndermesi engellenir.
 * Başlığı tarayıcı ekler, sayfa değiştiremez.
 */
export const sameOriginWrites = defineMiddleware(async (c, next) => {
  const site = c.req.header('Sec-Fetch-Site');
  const isRead = c.req.method === 'GET' || c.req.method === 'HEAD';
  if (!isRead && site !== undefined && site !== 'same-origin') {
    throw new ForbiddenError('Bu istek başka bir siteden gönderilemez.');
  }
  await next();
});
