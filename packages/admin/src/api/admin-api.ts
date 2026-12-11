import {
  type CommentStatus,
  type CreateMediaInput,
  type CreatePostInput,
  type CreatedWebhook,
  createdWebhookSchema,
  type CreateTermInput,
  type Media,
  mediaFileKey,
  mediaSchema,
  moderatedCommentSchema,
  type PackageManifest,
  type Post,
  postSchema,
  type PostStatus,
  type PostSummary,
  postSummarySchema,
  type PostType,
  type PublicComment,
  publicCommentSchema,
  type SiteData,
  siteDataSchema,
  type SetupState,
  setupStateSchema,
  type SiteSettings,
  siteSettingsSchema,
  siteStatsSchema,
  type StoredPackage,
  storedPackageSchema,
  type Term,
  termSchema,
  type UpdatePostInput,
  type UpdateTermInput,
  type Webhook,
  webhookSchema,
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

const packageListSchema = z.object({ items: z.array(storedPackageSchema) });
const webhookListSchema = z.object({ items: z.array(webhookSchema) });
const packagePath = (name: string, version: string) => `/packages/${name}/${version}`;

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
  const listPosts = ({ type, status, cursor }: PostFilter) => {
    const query = new URLSearchParams({ type });
    if (status) query.set('status', status);
    if (cursor) query.set('cursor', cursor);
    return client.get(`/posts?${query}`, postListSchema);
  };
  /** Çöp kutusundakiler dahil. */
  const allPosts = async (): Promise<readonly PostSummary[]> => {
    const statuses: readonly PostStatus[] = ['draft', 'scheduled', 'published', 'trashed'];
    const lists = await Promise.all(
      statuses.map((status) =>
        readAll(async (cursor) => {
          const page = await listPosts({ type: 'post', status, ...(cursor && { cursor }) });
          return { items: page.items, next: page.nextCursor };
        }),
      ),
    );
    return lists.flat();
  };
  return {
    listPosts,
    /** Yayındaki bütün yazıların özeti. */
    allPublished: (): Promise<readonly PostSummary[]> =>
      readAll(async (cursor) => {
        const page = await listPosts({
          type: 'post',
          status: 'published',
          ...(cursor && { cursor }),
        });
        return { items: page.items, next: page.nextCursor };
      }),
    /** Çöp kutusundakiler dahil bütün yazıların adresleri. */
    async postSlugs(): Promise<ReadonlySet<string>> {
      return new Set((await allPosts()).map(({ slug }) => slug));
    },
    /** Serilerin adı ve o yazı dışındaki son bölümü. */
    async seriesParts(exceptPostId: string): Promise<ReadonlyMap<string, number>> {
      const parts = new Map<string, number>();
      for (const { id, status, series } of await allPosts()) {
        if (!series || id === exceptPostId || status === 'trashed') continue;
        parts.set(series.name, Math.max(series.part, parts.get(series.name) ?? 0));
      }
      return parts;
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
    setup: (): Promise<SetupState> => client.get('/deploy/setup', setupStateSchema),
    /** Zamanlanmış yazılar ve yayına hazır olup olmadıkları. */
    schedule: async () => (await client.get('/deploy/schedule', scheduleSchema)).items,

    settings: (): Promise<SiteSettings> => client.get('/site/settings', siteSettingsSchema),
    saveSettings: (settings: SiteSettings): Promise<SiteSettings> =>
      client.put('/site/settings', settings, siteSettingsSchema),

    packages: async (): Promise<readonly StoredPackage[]> =>
      (await client.get('/packages', packageListSchema)).items,
    async packageFile(name: string, version: string): Promise<Uint8Array> {
      const response = await client.send(`${packagePath(name, version)}/file`);
      return new Uint8Array(await response.arrayBuffer());
    },
    async uploadPackage(manifest: PackageManifest, zip: Blob): Promise<void> {
      await client.send(`${packagePath(manifest.name, manifest.version)}/file`, {
        method: 'PUT',
        body: zip,
        headers: { 'Content-Type': 'application/zip' },
      });
      await client.send('/packages', { method: 'POST', json: manifest });
    },
    async deletePackage(name: string, version: string): Promise<void> {
      await client.send(packagePath(name, version), { method: 'DELETE' });
    },

    webhooks: async (): Promise<readonly Webhook[]> =>
      (await client.get('/webhooks', webhookListSchema)).items,
    createWebhook: (url: string): Promise<CreatedWebhook> =>
      client.post('/webhooks', { url }, createdWebhookSchema),
    async testWebhook(id: string): Promise<void> {
      await client.send(`/webhooks/${id}/test`, { method: 'POST' });
    },
    async deleteWebhook(id: string): Promise<void> {
      await client.send(`/webhooks/${id}`, { method: 'DELETE' });
    },

    createTerm: (input: CreateTermInput): Promise<Term> => client.post('/terms', input, termSchema),
    updateTerm: (id: string, input: UpdateTermInput): Promise<Term> =>
      client.put(`/terms/${id}`, input, termSchema),
    async reorderTerms(ids: readonly string[]): Promise<void> {
      await client.send('/terms/order', { method: 'PUT', json: { ids } });
    },
    async deleteTerm(id: string): Promise<void> {
      await client.send(`/terms/${id}`, { method: 'DELETE' });
    },

    async uploadMediaFile(key: string, file: Blob): Promise<void> {
      await client.send(`/media/files/${key}`, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': file.type },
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
