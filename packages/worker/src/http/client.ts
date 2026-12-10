import type { Context } from 'hono';

/** Bu bilgiler saklanmaz; yalnızca özet veya sınıf olarak kullanılır. */
export function visitorOf(c: Context): { readonly ip: string; readonly userAgent: string } {
  return {
    ip: c.req.header('CF-Connecting-IP') ?? 'bilinmiyor',
    userAgent: c.req.header('User-Agent') ?? '',
  };
}
