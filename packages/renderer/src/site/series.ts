import { postPath, readSeries, seriesPath, slugify } from '@cfblog/core';
import type { PublishedPost } from './snapshot.ts';
import type { SeriesView } from './page-view.ts';

export interface Series {
  readonly slug: string;
  readonly name: string;
  /** Birinci bölümden sona. */
  readonly posts: readonly PublishedPost[];
}

/** Yayında en az iki bölümü olan seriler. */
export function findSeries(posts: readonly PublishedPost[]): readonly Series[] {
  const entries = posts.flatMap((post) => {
    const series = readSeries(post.meta);
    return series ? [{ post, ...series, slug: slugify(series.name) }] : [];
  });
  return [...Map.groupBy(entries, ({ slug }) => slug)]
    .filter(([slug, parts]) => slug !== '' && parts.length > 1)
    .map(([slug, parts]) => {
      const sorted = parts.toSorted(
        (a, b) => a.part - b.part || a.post.publishedAt.localeCompare(b.post.publishedAt),
      );
      return { slug, name: sorted[0]?.name ?? slug, posts: sorted.map(({ post }) => post) };
    });
}

export function seriesView({ name, slug, posts }: Series, current: PublishedPost): SeriesView {
  const parts = posts.map((post) => ({
    title: post.title,
    url: postPath(post),
    is_current: post.id === current.id,
  }));
  const index = parts.findIndex(({ is_current }) => is_current);
  return {
    name,
    url: seriesPath(slug),
    part: index + 1,
    total: parts.length,
    parts,
    previous: parts[index - 1] ?? null,
    next: parts[index + 1] ?? null,
  };
}
