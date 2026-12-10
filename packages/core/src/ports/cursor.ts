import { ValidationError } from '../errors/domain-error.ts';

export interface PostCursor {
  readonly updatedAt: string;
  readonly id: string;
}

const SEPARATOR = '~';

export function encodePostCursor(cursor: PostCursor): string {
  return `${cursor.updatedAt}${SEPARATOR}${cursor.id}`;
}

export function decodePostCursor(value: string): PostCursor {
  const at = value.indexOf(SEPARATOR);
  const updatedAt = value.slice(0, Math.max(at, 0));
  const id = value.slice(at + 1);
  if (at < 1 || !id || Number.isNaN(Date.parse(updatedAt))) {
    throw new ValidationError('Geçersiz sayfalama imleci.');
  }
  return { updatedAt, id };
}
