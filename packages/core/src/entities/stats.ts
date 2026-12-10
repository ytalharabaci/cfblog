import { z } from 'zod';

const countSchema = z.object({ name: z.string(), views: z.number().nonnegative() });

export const siteStatsSchema = z.object({
  generatedAt: z.string(),
  /** `name` bir gündür: `2026-01-31`. */
  days: z.array(countSchema),
  posts: z.array(countSchema.extend({ id: z.string(), path: z.string() })),
  referrers: z.array(countSchema),
  countries: z.array(countSchema),
  devices: z.array(countSchema),
});
export type SiteStats = z.infer<typeof siteStatsSchema>;
export type ViewCount = z.infer<typeof countSchema>;

export const STATS_DAYS = 30;
