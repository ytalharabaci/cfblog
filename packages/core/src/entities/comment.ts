import { z } from 'zod';
import { timestampSchema } from './post.ts';

export const commentStatusSchema = z.enum(['pending', 'approved', 'spam', 'trashed']);
export type CommentStatus = z.infer<typeof commentStatusSchema>;

/** Ziyaretçiye gösterilen, onaylanmış yorum. İçerik düz metindir. */
export const publicCommentSchema = z.object({
  id: z.string(),
  postId: z.string(),
  parentId: z.string().nullable(),
  authorName: z.string(),
  content: z.string(),
  createdAt: timestampSchema,
  approvedAt: timestampSchema,
});
export type PublicComment = z.infer<typeof publicCommentSchema>;

/** Panelde gösterilen hali. */
export const moderatedCommentSchema = publicCommentSchema.extend({
  approvedAt: timestampSchema.nullable(),
  status: commentStatusSchema,
  postTitle: z.string(),
});
export type ModeratedComment = z.infer<typeof moderatedCommentSchema>;

export interface StoredComment {
  readonly id: string;
  readonly postId: string;
  readonly parentId: string | null;
  readonly status: CommentStatus;
  readonly createdAt: string;
  readonly editKeyHash: string;
}

export interface NewComment extends StoredComment {
  readonly authorName: string;
  readonly content: string;
  readonly ipHash: string;
}

export const COMMENT_EDIT_WINDOW_MS = 15 * 60 * 1000;
export const COMMENT_NAME_MAX = 60;
export const COMMENT_MAX = 3000;

// Görünmez karakterlerle başka bir ad taklit edilebilir; ad tek satırdır.
const nameSchema = z
  .string()
  .max(500)
  .transform((value) =>
    value
      .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
  .pipe(z.string().min(1, 'Adınızı yazın.').max(COMMENT_NAME_MAX, 'Ad çok uzun.'));

const contentSchema = z
  .string()
  .max(20_000)
  .transform((value) =>
    value
      .replace(/\r\n?/g, '\n')
      .replace(/[^\P{Cc}\n\t]/gu, '')
      .trim(),
  )
  .pipe(z.string().min(1, 'Yorumunuzu yazın.').max(COMMENT_MAX, 'Yorum çok uzun.'));

const idSchema = z.string().min(1).max(64);
const tokenSchema = z.string().min(1).max(2048);

export const createCommentInputSchema = z.object({
  postId: idSchema,
  parentId: idSchema.nullable().default(null),
  authorName: nameSchema,
  content: contentSchema,
  turnstileToken: tokenSchema,
});
export type CreateCommentInput = z.infer<typeof createCommentInputSchema>;

export const editCommentInputSchema = z.object({ content: contentSchema });
export const likeInputSchema = z.object({ postId: idSchema, turnstileToken: tokenSchema });
export const hitInputSchema = z.object({
  postId: idSchema,
  /** Sayfada bulunan en yeni yorumun onay tarihi; yoksa boş. */
  since: z.literal('').or(timestampSchema).default(''),
  /** Ziyaretçinin geldiği sitenin alan adı. */
  referrer: z
    .string()
    .max(253)
    .regex(/^[a-z0-9.-]*$/)
    .catch('')
    .default(''),
});

/** `/api/hit` yanıtı; tüm ziyaretçiler için aynıdır, önbelleğe alınır. */
export interface HitResponse {
  readonly likes: number;
  readonly likesEnabled: boolean;
  readonly commentsEnabled: boolean;
  readonly newComments: readonly PublicComment[];
}

/** Yanıtlar tek seviyedir. Üstü görünmeyen yanıt da gösterilmez. */
export interface CommentThread {
  readonly comment: PublicComment;
  readonly replies: readonly PublicComment[];
}

export function threadComments(comments: readonly PublicComment[]): readonly CommentThread[] {
  const sorted = comments.toSorted(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
  return sorted
    .filter(({ parentId }) => parentId === null)
    .map((comment) => ({
      comment,
      replies: sorted.filter(({ parentId }) => parentId === comment.id),
    }));
}
