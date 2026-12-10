import {
  type CommentStatus,
  type CreateMediaInput,
  type CreatePostInput,
  type CreateTermInput,
  type Media,
  mediaFileKey,
  MEDIA_MIME,
  mediaSchema,
  moderatedCommentSchema,
  type Post,
  postSchema,
  type PostStatus,
  postSummarySchema,
  type PostType,
  type PublicComment,
  publicCommentSchema,
  type SiteData,
  siteDataSchema,
  type SiteSettings,
  siteSettingsSchema,
  siteStatsSchema,
  type Term,
  termSchema,
  type UpdatePostInput,
  type UpdateTermInput,
} from '@cfblog/core';
import { z } from 'zod';
import type { ApiClient } from './client.ts';

const postListSchema = z.object({
  items: z.array(postSummarySchema),
  nextCursor: z.string().nullable(),
});
const exportPage = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), next: z.string().nullable() });
const postPageSchema = exportPage(postSchema);
const commentPageSchema = exportPage(publicCommentSchema);
const commentListSchema = z.object({
  items: z.array(moderatedCommentSchema),
  nextCursor: z.string().nullable(),
});
const statsSchema = z.object({ configured: z.boolean(), stats: siteStatsSchema.nullable() });
const scheduleSchema = z.object({
  items: z.array(z.object({ id: z.string(), title: z.string(), isReady: z.boolean() })),
});

/** Derleme verisi sayfa sayfa gelir; hepsini toplar. */
async function readAll<T>(
  load: (after: string) => Promise<{ readonly items: T[]; readonly next: string | null }>,
): Promise<readonly T[]> {
  const all: T[] = [];
  for (let after: string | null = ''; after !== null;) {
    const page: { readonly items: T[]; readonly next: string | null } = await load(after);
    all.push(...page.items);
    after = page.next;
  }
  return all;
}

export interface PostFilter {
  readonly type: PostType;
  readonly status: PostStatus | null;
  readonly cursor?: string;
}

export function createAdminApi(client: ApiClient) {
  return {
    listPosts({ type, status, cursor }: PostFilter) {
      const query = new URLSearchParams({ type });
      if (status) query.set('status', status);
      if (cursor) query.set('cursor', cursor);
      return client.get(`/posts?${query}`, postListSchema);
    },
    getPost: (id: string): Promise<Post> => client.get(`/posts/${id}`, postSchema),
    createPost: (input: Partial<CreatePostInput>): Promise<Post> =>
      client.post('/posts', input, postSchema),
    updatePost: (id: string, input: UpdatePostInput): Promise<Post> =>
      client.put(`/posts/${id}`, input, postSchema),

    siteData: (): Promise<SiteData> => client.get('/site/data', siteDataSchema),
    publishedPosts: (withScheduled: boolean): Promise<readonly Post[]> =>
      readAll((after) =>
        client.get(
          `/site/posts?scheduled=${withScheduled}&after=${encodeURIComponent(after)}`,
          postPageSchema,
        ),
      ),
    approvedComments: (): Promise<readonly PublicComment[]> =>
      readAll((after) =>
        client.get(`/site/comments?after=${encodeURIComponent(after)}`, commentPageSchema),
      ),

    listComments(status: CommentStatus, cursor?: string) {
      const query = new URLSearchParams({ status });
      if (cursor) query.set('cursor', cursor);
      return client.get(`/comments?${query}`, commentListSchema);
    },
    async setCommentStatus(id: string, status: CommentStatus): Promise<void> {
      await client.send(`/comments/${id}`, { method: 'PATCH', json: { status } });
    },
    async deleteComment(id: string): Promise<void> {
      await client.send(`/comments/${id}`, { method: 'DELETE' });
    },
    stats: () => client.get('/stats', statsSchema),
    /** Zamanlanmış yazılar ve yayına hazır olup olmadıkları. */
    schedule: async () => (await client.get('/deploy/schedule', scheduleSchema)).items,

    saveSettings: (settings: SiteSettings): Promise<SiteSettings> =>
      client.put('/site/settings', settings, siteSettingsSchema),

    createTerm: (input: CreateTermInput): Promise<Term> => client.post('/terms', input, termSchema),
    updateTerm: (id: string, input: UpdateTermInput): Promise<Term> =>
      client.put(`/terms/${id}`, input, termSchema),
    async deleteTerm(id: string): Promise<void> {
      await client.send(`/terms/${id}`, { method: 'DELETE' });
    },

    async uploadMediaFile(baseKey: string, width: number, file: Blob): Promise<void> {
      await client.send(`/media/files/${mediaFileKey(baseKey, width)}`, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': MEDIA_MIME },
      });
    },
    createMedia: (input: CreateMediaInput): Promise<Media> =>
      client.post('/media', input, mediaSchema),
    async updateMediaAlt(id: string, alt: string): Promise<void> {
      await client.send(`/media/${id}`, { method: 'PATCH', json: { alt } });
    },
    async deleteMedia(id: string): Promise<void> {
      await client.send(`/media/${id}`, { method: 'DELETE' });
    },
  };
}

export type AdminApi = ReturnType<typeof createAdminApi>;

/** Panelde görseller herkese açık adres yerine API'den gösterilir; alan adı bağlanmadan da çalışır. */
export function mediaPreviewUrl(media: Media, minWidth = 0): string {
  const variant = media.variants.find(({ width }) => width >= minWidth) ?? media.variants.at(-1);
  return `/admin/api/media/files/${mediaFileKey(media.baseKey, variant?.width ?? media.width)}`;
}
