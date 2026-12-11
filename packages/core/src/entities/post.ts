import { z } from 'zod';
import { MAX_SLUG_LENGTH } from '../text/slug.ts';
import { postSeriesSchema } from './series.ts';

export const postTypeSchema = z.enum(['post', 'page']);
export const postStatusSchema = z.enum(['draft', 'scheduled', 'published', 'trashed']);
export const slugSchema = z
  .string()
  .max(MAX_SLUG_LENGTH)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug yalnızca küçük harf, rakam ve tire içerebilir.');
/** Metin olarak sıralanabilsin diye tüm tarihler UTC ve aynı biçimdedir. */
export const timestampSchema = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value).toISOString());

export const postSchema = z.object({
  id: z.string().min(1),
  type: postTypeSchema,
  slug: slugSchema,
  title: z.string(),
  excerpt: z.string(),
  contentMd: z.string(),
  coverMediaId: z.string().nullable(),
  status: postStatusSchema,
  publishedAt: timestampSchema.nullable(),
  updatedAt: timestampSchema,
  version: z.number().int().positive(),
  /** `null`: genel site ayarını devral. */
  commentsEnabled: z.boolean().nullable(),
  likesEnabled: z.boolean().nullable(),
  meta: z.record(z.string(), z.unknown()),
  termIds: z.array(z.string()),
});

export type PostType = z.infer<typeof postTypeSchema>;
export type PostStatus = z.infer<typeof postStatusSchema>;
export type Post = z.infer<typeof postSchema>;
/** Sürüm numarasını depo belirler. */
export type PostDraft = Omit<Post, 'version'>;

export const postSummarySchema = postSchema
  .omit({ contentMd: true, meta: true, termIds: true })
  .extend({ series: postSeriesSchema.nullable() });
export type PostSummary = z.infer<typeof postSummarySchema>;

export const postRevisionSchema = z.object({
  id: z.string(),
  postId: z.string(),
  title: z.string(),
  contentMd: z.string(),
  createdAt: z.string(),
});
export type PostRevision = z.infer<typeof postRevisionSchema>;

// D1 satır sınırı 2 MB; diğer kolonlara pay bırakılır.
const MAX_CONTENT_LENGTH = 500_000;

const requiredTitle = z.string().trim().min(1).max(300);

const optionalFields = {
  slug: slugSchema,
  excerpt: z.string().max(1000),
  contentMd: z.string().max(MAX_CONTENT_LENGTH),
  coverMediaId: z.string().min(1).nullable(),
  publishedAt: timestampSchema.nullable(),
  commentsEnabled: z.boolean().nullable(),
  likesEnabled: z.boolean().nullable(),
  meta: z
    .record(z.string(), z.unknown())
    .refine((meta) => JSON.stringify(meta).length <= 20_000, 'Meta verisi çok büyük.'),
  termIds: z.array(z.string().min(1)).max(20),
};

export const createPostInputSchema = z
  .object(optionalFields)
  .partial()
  .extend({
    title: requiredTitle,
    type: postTypeSchema.default('post'),
    status: z.enum(['draft', 'scheduled', 'published']).default('draft'),
  });

export const updatePostInputSchema = z
  .object({ ...optionalFields, title: requiredTitle, status: postStatusSchema })
  .partial()
  .extend({ version: z.number().int().positive() });

export type CreatePostInput = z.infer<typeof createPostInputSchema>;
export type UpdatePostInput = z.infer<typeof updatePostInputSchema>;
