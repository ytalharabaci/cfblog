import type { HitResponse } from '@cfblog/core';

declare global {
  interface Window {
    /** `visit` scriptinin isteği. Okunamadıysa `null` ile biter. */
    cfblogVisit?: Promise<HitResponse | null>;
  }
}

export async function visitResponse(): Promise<HitResponse | null> {
  return (await window.cfblogVisit) ?? null;
}
