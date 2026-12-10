import { ValidationError } from '@cfblog/core';
import { zValidator } from '@hono/zod-validator';
import type { z } from 'zod';

/** `zValidator`, ama hatayı ortak hata biçimine çevirir. */
export function validate<T extends z.ZodType, K extends 'json' | 'query' | 'param'>(
  target: K,
  schema: T,
) {
  return zValidator(target, schema, (result) => {
    if (result.success) return;
    throw new ValidationError(
      'Gönderilen bilgiler geçersiz.',
      result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
    );
  });
}
