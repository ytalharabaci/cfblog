import { randomBytes, randomUUID } from 'node:crypto';

/** Dış dünyaya bağlı işler; testlerde yerine geçilir. */
export interface Web {
  fetch(url: string, init?: RequestInit): Promise<Response>;
  wait(ms: number): Promise<void>;
  now(): Date;
  newId(): string;
  newSalt(): string;
}

export const web: Web = {
  fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(30_000) }),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => new Date(),
  newId: () => randomUUID(),
  newSalt: () => randomBytes(32).toString('hex'),
};
