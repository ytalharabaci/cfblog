import type {
  Post,
  PostDraft,
  PostRevision,
  PostStatus,
  PostSummary,
  PostType,
} from '../entities/post.ts';
import type { Redirect } from '../entities/redirect.ts';

export interface PostQuery {
  readonly type?: PostType | undefined;
  readonly status?: PostStatus | undefined;
  readonly limit: number;
  readonly cursor?: string | undefined;
}

export interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

export interface PostReader {
  getById(id: string): Promise<Post | null>;
  getBySlug(type: PostType, slug: string): Promise<Post | null>;
  /**
   * Son güncellenen en üstte.
   * @throws ValidationError imleç geçersizse
   */
  list(query: PostQuery): Promise<Page<PostSummary>>;
  /** En yeni sürüm en üstte. */
  listRevisions(postId: string, limit: number): Promise<readonly PostRevision[]>;
}

/** Yazıyla birlikte ya hep ya hiç kaydedilen ek değişiklikler. */
export interface PostSaveEffects {
  readonly revision?: PostRevision;
  readonly redirect?: Redirect;
}

/** `expectedVersion` için: yazı henüz yok, yeni kayıt oluştur. */
export const NEW_POST_VERSION = 0;

export interface PostWriter {
  /**
   * @throws ConflictError sürüm eskiyse veya (type, slug) başka bir yazıdaysa
   * @throws ValidationError var olmayan bir terim veya görsel verilirse
   */
  save(draft: PostDraft, expectedVersion: number, effects?: PostSaveEffects): Promise<Post>;
}
