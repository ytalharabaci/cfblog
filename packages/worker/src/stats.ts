import { postPath, postTypeSchema, type SiteStats, type ViewCount } from '@cfblog/core';
import { z } from 'zod';
import { AnalyticsReader } from './adapters/analytics.ts';
import { cloudflareUrls } from './adapters/cloudflare-api.ts';
import { R2SystemStore } from './adapters/r2-store.ts';
import type { WorkerEnv } from './env.ts';

const postRowSchema = z.object({
  id: z.string(),
  type: postTypeSchema,
  slug: z.string(),
  title: z.string(),
});

export function analyticsReader(env: WorkerEnv): AnalyticsReader | null {
  const urls = cloudflareUrls(env);
  return urls && env.CF_ANALYTICS_TOKEN
    ? new AnalyticsReader(urls.account, env.CF_ANALYTICS_TOKEN)
    : null;
}

/** Saatlik toplamları R2'ye yazar; panel yalnızca bu dosyayı okur. */
export async function refreshStats(env: WorkerEnv): Promise<void> {
  const reader = analyticsReader(env);
  if (!reader) return;
  const [days, postCounts, referrers, countries, devices] = await Promise.all([
    reader.count('days'),
    reader.count('posts'),
    reader.count('referrers'),
    reader.count('countries'),
    reader.count('devices'),
  ]);
  const stats: SiteStats = {
    generatedAt: new Date().toISOString(),
    days: days.toSorted((a, b) => a.name.localeCompare(b.name)),
    posts: await withTitles(env.DB, postCounts),
    referrers: [...referrers],
    countries: [...countries],
    devices: [...devices],
  };
  await new R2SystemStore(env.BUCKET).writeStats(JSON.stringify(stats));
}

/** Silinmiş yazılar listeden düşer. */
async function withTitles(
  db: D1Database,
  counts: readonly ViewCount[],
): Promise<SiteStats['posts']> {
  if (counts.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT id, type, slug, title FROM posts WHERE id IN (${counts.map(() => '?').join(', ')})`,
    )
    .bind(...counts.map(({ name }) => name))
    .all();
  const posts = new Map(results.map((row) => [String(row['id']), postRowSchema.parse(row)]));
  return counts.flatMap(({ name, views }) => {
    const post = posts.get(name);
    return post ? [{ id: name, name: post.title, path: postPath(post), views }] : [];
  });
}
