import { z } from 'zod';

/** Yazının bulunduğu seri. Yazının `meta.series` alanında saklanır. */
export const postSeriesSchema = z.object({
  name: z.string().trim().min(1).max(100),
  /** Bölümler bu sayıya göre dizilir. */
  part: z.number().int().min(1).max(999),
});
export type PostSeries = z.infer<typeof postSeriesSchema>;

type Meta = Readonly<Record<string, unknown>>;

export function readSeries(meta: Meta): PostSeries | null {
  return postSeriesSchema.safeParse(meta['series']).data ?? null;
}

export function withSeries(meta: Meta, series: PostSeries | null): Record<string, unknown> {
  const { series: _previous, ...rest } = meta;
  return series ? { ...rest, series } : rest;
}
