import { DomainError, type DomainErrorCode, ValidationError } from '@cfblog/core';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

const STATUS = {
  validation: 422,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  unavailable: 503,
  upstream: 502,
  rate_limited: 429,
} as const satisfies Record<DomainErrorCode, number>;

/** Tüm hataların HTTP yanıtına çevrildiği tek yer. İç ayrıntılar istemciye gitmez. */
export function handleError(error: Error, c: Context): Response {
  if (error instanceof DomainError) {
    const issues = error instanceof ValidationError ? error.issues : [];
    return c.json(
      { error: { code: error.code, message: error.message, ...(issues.length > 0 && { issues }) } },
      STATUS[error.code],
    );
  }
  if (error instanceof HTTPException) {
    return c.json({ error: { code: 'bad_request', message: 'İstek geçersiz.' } }, error.status);
  }
  console.error(error);
  return c.json({ error: { code: 'internal', message: 'Beklenmeyen bir hata oluştu.' } }, 500);
}

export function handleNotFound(c: Context): Response {
  return c.json({ error: { code: 'not_found', message: 'Adres bulunamadı.' } }, 404);
}
