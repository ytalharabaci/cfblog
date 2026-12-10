import { STATS_DAYS, UpstreamError, type ViewCount } from '@cfblog/core';
import { z } from 'zod';

/** `cloudflare.config.ts` ile aynı olmalı. */
const DATASET = 'cfblog_hits';

export interface Hit {
  readonly postId: string;
  readonly referrer: string;
  readonly country: string;
  readonly userAgent: string;
}

const BOT = /bot|crawl|spider|slurp|lighthouse|headless/i;

/** Okunmayı kaydeder. Ziyaretçiyi tanıtan hiçbir bilgi yazılmaz. */
export function recordHit(dataset: AnalyticsEngineDataset | undefined, hit: Hit): void {
  if (BOT.test(hit.userAgent)) return;
  dataset?.writeDataPoint({
    indexes: [hit.postId],
    blobs: [hit.postId, hit.referrer, hit.country, deviceOf(hit.userAgent)],
    doubles: [1],
  });
}

function deviceOf(userAgent: string): 'mobile' | 'tablet' | 'desktop' {
  if (/ipad|tablet/i.test(userAgent)) return 'tablet';
  return /mobi|android|iphone/i.test(userAgent) ? 'mobile' : 'desktop';
}

const DIMENSIONS = {
  days: { expression: `formatDateTime(timestamp, '%Y-%m-%d')`, limit: STATS_DAYS + 1 },
  posts: { expression: 'blob1', limit: 50 },
  referrers: { expression: 'blob2', limit: 20 },
  countries: { expression: 'blob3', limit: 20 },
  devices: { expression: 'blob4', limit: 3 },
} as const;
export type Dimension = keyof typeof DIMENSIONS;

// Büyük sayılar JSON'da metin olarak gelir.
const resultSchema = z.object({
  data: z.array(z.object({ name: z.string(), views: z.coerce.number() })),
});

export class AnalyticsReader {
  readonly #accountUrl: string;
  readonly #token: string;

  constructor(accountUrl: string, token: string) {
    this.#accountUrl = accountUrl;
    this.#token = token;
  }

  async count(dimension: Dimension): Promise<readonly ViewCount[]> {
    const { expression, limit } = DIMENSIONS[dimension];
    const response = await fetch(`${this.#accountUrl}/analytics_engine/sql`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.#token}` },
      // Yoğun günlerde veri örneklenir; gerçek sayı örnekleme aralıklarının toplamıdır.
      body:
        `SELECT ${expression} AS name, SUM(_sample_interval) AS views FROM ${DATASET} ` +
        `WHERE timestamp > NOW() - INTERVAL '${STATS_DAYS}' DAY ` +
        `GROUP BY name ORDER BY views DESC LIMIT ${limit} FORMAT JSON`,
    });
    if (!response.ok) throw new UpstreamError(`İstatistik okunamadı: HTTP ${response.status}`);
    return resultSchema.parse(await response.json()).data;
  }
}
