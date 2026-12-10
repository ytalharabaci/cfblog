import { ValidationError } from '@cfblog/core';
import type { Context } from 'hono';

/** Çözülmeden iletilecek gövde. Uzunluğu önceden bilinmeli ki sınır denetlenebilsin. */
export function streamBody(c: Context, maxBytes: number): ReadableStream {
  const length = Number(c.req.header('Content-Length'));
  const { body } = c.req.raw;
  if (!body || !Number.isInteger(length) || length < 1) throw new ValidationError('Gövde boş.');
  if (length > maxBytes) throw new ValidationError('Gönderilen dosya çok büyük.');
  return body;
}
