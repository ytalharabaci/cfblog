import type {
  CommentStatus,
  ModeratedComment,
  NewComment,
  PublicComment,
  StoredComment,
} from '../entities/comment.ts';
import type { InteractionTarget } from '../entities/interaction.ts';

export interface CommentQuery {
  readonly status: CommentStatus;
  readonly limit: number;
  readonly cursor?: string | undefined;
}

export interface CommentReader {
  getById(id: string): Promise<StoredComment | null>;
  /** Bu tarihten sonra onaylananlar. `since` boşsa hepsi. */
  approvedSince(postId: string, since: string, limit: number): Promise<readonly PublicComment[]>;
}

export interface CommentLister {
  list(query: CommentQuery): Promise<{
    readonly items: readonly ModeratedComment[];
    readonly nextCursor: string | null;
  }>;
}

/** Aynı ziyaretçinin `since` tarihinden sonra yazabileceği yorum sayısı. */
export interface RateLimit {
  readonly since: string;
  readonly max: number;
}

export interface CommentWriter {
  /** Sınır aşılmışsa eklemez, `false` döner. */
  add(comment: NewComment, limit: RateLimit): Promise<boolean>;
  /** Yorum o sırada başka bir duruma geçmişse değiştirmez, `false` döner. */
  update(
    current: StoredComment,
    changes: {
      readonly status: CommentStatus;
      readonly approvedAt: string | null;
      readonly content?: string;
    },
  ): Promise<boolean>;
  /** Yanıtı olan yorum silinmez, `false` döner. */
  remove(current: StoredComment): Promise<boolean>;
}

export interface InteractionTargets {
  /** Yalnızca yayındaki yazılar. */
  find(postId: string): Promise<InteractionTarget | null>;
}

export interface LikeStore {
  count(postId: string): Promise<number>;
  /** Aynı ziyaretçi ikinci kez sayılmaz. Güncel toplamı döner. */
  add(postId: string, visitorHash: string, at: string): Promise<number>;
}

export interface HumanVerifier {
  verify(token: string): Promise<boolean>;
}

/** Ziyaretçi verisi yalnızca tuzlanmış özet olarak saklanır. */
export interface VisitorHasher {
  hash(...parts: readonly string[]): Promise<string>;
}
