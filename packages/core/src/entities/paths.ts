import type { PostType } from './post.ts';
import type { Taxonomy } from './term.ts';

/** Site adreslerinin tek tanımı: derleyici, yönlendirmeler ve admin aynı kuralı kullanır. */
const RESERVED_PAGE_SLUGS: ReadonlySet<string> = new Set([
  '404',
  'admin',
  'api',
  'blog',
  'category',
  'cdn-cgi',
  'index',
  'media',
  'page',
  'search',
  'series',
  'tag',
]);

export function isReservedPageSlug(slug: string): boolean {
  return RESERVED_PAGE_SLUGS.has(slug);
}

export function postPath(post: { readonly type: PostType; readonly slug: string }): string {
  return post.type === 'post' ? `/blog/${post.slug}/` : `/${post.slug}/`;
}

export function termPath(term: { readonly taxonomy: Taxonomy; readonly slug: string }): string {
  return `/${term.taxonomy}/${term.slug}/`;
}

export function seriesPath(slug: string): string {
  return `/series/${slug}/`;
}

/** `/category/x/` + 2 → `/category/x/page/2/` */
export function paginatedPath(basePath: string, page: number): string {
  return page <= 1 ? basePath : `${basePath}page/${page}/`;
}
