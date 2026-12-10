import { type Post, siteSettingsSchema, type Term } from '@cfblog/core';
import type { HtmlSanitizer, SiteSnapshot } from '../src/index.ts';

/** Testlerde ham çıktıyı görmek için; temizleme adımının çağrıldığı ayrıca sınanır. */
export const rawHtml: HtmlSanitizer = { sanitize: (html) => html };
export const NOW = new Date('2026-06-01T00:00:00.000Z');

export function makePost(id: string, overrides: Partial<Post> = {}): Post {
  return {
    id,
    type: 'post',
    slug: id,
    title: `Yazı ${id}`,
    excerpt: '',
    contentMd: `İçerik ${id}`,
    coverMediaId: null,
    status: 'published',
    publishedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 1,
    commentsEnabled: null,
    likesEnabled: null,
    meta: {},
    termIds: [],
    ...overrides,
  };
}

export function makeTerm(id: string, overrides: Partial<Term> = {}): Term {
  return {
    id,
    taxonomy: 'category',
    slug: id,
    name: id,
    parentId: null,
    description: '',
    ...overrides,
  };
}

export function makeSnapshot(overrides: Partial<SiteSnapshot> = {}): SiteSnapshot {
  return {
    settings: siteSettingsSchema.parse({
      title: 'Test',
      authorName: 'Ayşe',
      baseUrl: 'https://ornek.com',
      postsPerPage: 2,
    }),
    posts: [],
    comments: [],
    terms: [],
    media: [],
    redirects: [],
    ...overrides,
  };
}
