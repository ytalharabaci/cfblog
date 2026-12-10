import {
  type CreateMediaInput,
  type CreatePostInput,
  type CreateTermInput,
  type Media,
  mediaFileKey,
  MEDIA_MIME,
  mediaSchema,
  type Post,
  postSchema,
  type PostStatus,
  postSummarySchema,
  type PostType,
  type SiteData,
  siteDataSchema,
  type SiteSettings,
  siteSettingsSchema,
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
const exportPageSchema = z.object({ items: z.array(postSchema), next: z.string().nullable() });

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
    async publishedPosts(): Promise<readonly Post[]> {
      const posts: Post[] = [];
      for (let after: string | null = ''; after !== null;) {
        const page: z.infer<typeof exportPageSchema> = await client.get(
          `/site/posts?after=${encodeURIComponent(after)}`,
          exportPageSchema,
        );
        posts.push(...page.items);
        after = page.next;
      }
      return posts;
    },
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
