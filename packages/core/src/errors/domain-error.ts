export type DomainErrorCode =
  | 'validation'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'unavailable'
  | 'upstream'
  | 'rate_limited';

export abstract class DomainError extends Error {
  abstract readonly code: DomainErrorCode;
}

export interface ValidationIssue {
  readonly path: string;
  readonly message: string;
}

export class ValidationError extends DomainError {
  override readonly name = 'ValidationError';
  readonly code = 'validation';

  readonly issues: readonly ValidationIssue[];

  constructor(message: string, issues: readonly ValidationIssue[] = [], options?: ErrorOptions) {
    super(message, options);
    this.issues = issues;
  }
}

// Adlar sabit yazılır: derleme sırasında sınıf adları küçültülebilir.
export class UnauthorizedError extends DomainError {
  override readonly name = 'UnauthorizedError';
  readonly code = 'unauthorized';
}

export class ForbiddenError extends DomainError {
  override readonly name = 'ForbiddenError';
  readonly code = 'forbidden';
}

export class NotFoundError extends DomainError {
  override readonly name = 'NotFoundError';
  readonly code = 'not_found';
}

export class ConflictError extends DomainError {
  override readonly name = 'ConflictError';
  readonly code = 'conflict';
}

export class UnavailableError extends DomainError {
  override readonly name = 'UnavailableError';
  readonly code = 'unavailable';
}

export class RateLimitError extends DomainError {
  override readonly name = 'RateLimitError';
  readonly code = 'rate_limited';
}

/** Dış servis (Cloudflare API) isteği reddetti. */
export class UpstreamError extends DomainError {
  override readonly name = 'UpstreamError';
  readonly code = 'upstream';
}
