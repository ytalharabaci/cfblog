import {
  type CommentLister,
  type CommentQuery,
  type CommentReader,
  type CommentStatus,
  commentStatusSchema,
  type CommentWriter,
  decodePostCursor,
  encodePostCursor,
  moderatedCommentSchema,
  type NewComment,
  type PublicComment,
  publicCommentSchema,
  type RateLimit,
  type StoredComment,
} from '@cfblog/core';
import { z } from 'zod';

const COLUMNS = `c.id, c.post_id AS postId, c.parent_id AS parentId, c.author_name AS authorName,
  c.content_text AS content, c.created_at AS createdAt, c.approved_at AS approvedAt`;

const storedSchema = z.object({
  id: z.string(),
  postId: z.string(),
  parentId: z.string().nullable(),
  status: commentStatusSchema,
  createdAt: z.string(),
  editKeyHash: z.string(),
});

export class D1Comments implements CommentReader, CommentWriter, CommentLister {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  async getById(id: string): Promise<StoredComment | null> {
    const row = await this.#db
      .prepare(
        `SELECT id, post_id AS postId, parent_id AS parentId, status,
           created_at AS createdAt, edit_key_hash AS editKeyHash
         FROM comments WHERE id = ?`,
      )
      .bind(id)
      .first();
    return row ? storedSchema.parse(row) : null;
  }

  async approvedSince(
    postId: string,
    since: string,
    limit: number,
  ): Promise<readonly PublicComment[]> {
    const { results } = await this.#db
      .prepare(
        `SELECT ${COLUMNS} FROM comments c
         WHERE c.post_id = ? AND c.status = 'approved' AND c.approved_at > ?
         ORDER BY c.approved_at LIMIT ?`,
      )
      .bind(postId, since, limit)
      .all();
    return results.map((row) => publicCommentSchema.parse(row));
  }

  async list({ status, limit, cursor }: CommentQuery) {
    const after = cursor === undefined ? null : decodePostCursor(cursor);
    const { results } = await this.#db
      .prepare(
        `SELECT ${COLUMNS}, c.status, p.title AS postTitle
         FROM comments c JOIN posts p ON p.id = c.post_id
         WHERE c.status = ?${after ? ' AND (c.created_at, c.id) < (?, ?)' : ''}
         ORDER BY c.created_at DESC, c.id DESC LIMIT ?`,
      )
      .bind(status, ...(after ? [after.updatedAt, after.id] : []), limit + 1)
      .all();
    const items = results.slice(0, limit).map((row) => moderatedCommentSchema.parse(row));
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        last && results.length > limit
          ? encodePostCursor({ updatedAt: last.createdAt, id: last.id })
          : null,
    };
  }

  async add(comment: NewComment, limit: RateLimit): Promise<boolean> {
    // Sınır ve kayıt tek sorgudadır; aynı anda gelen istekler sınırı aşamaz.
    const { meta } = await this.#db
      .prepare(
        `INSERT INTO comments (id, post_id, parent_id, author_name, content_text, status,
           ip_hash, edit_key_hash, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT COUNT(*) FROM comments WHERE ip_hash = ? AND created_at > ?) < ?`,
      )
      .bind(
        comment.id,
        comment.postId,
        comment.parentId,
        comment.authorName,
        comment.content,
        comment.status,
        comment.ipHash,
        comment.editKeyHash,
        comment.createdAt,
        comment.ipHash,
        limit.since,
        limit.max,
      )
      .run();
    return meta.changes > 0;
  }

  async update(
    { id, postId, status }: StoredComment,
    changes: { status: CommentStatus; approvedAt: string | null; content?: string },
  ): Promise<boolean> {
    const [result] = await this.#db.batch([
      this.#db
        .prepare(
          `UPDATE comments SET status = ?, approved_at = ?, content_text = COALESCE(?, content_text)
           WHERE id = ? AND status = ?`,
        )
        .bind(changes.status, changes.approvedAt, changes.content ?? null, id, status),
      this.#countApproved(postId, isApproved(changes.status) - isApproved(status)),
    ]);
    return (result?.meta.changes ?? 0) > 0;
  }

  async remove({ id, postId, status }: StoredComment): Promise<boolean> {
    const [result] = await this.#db.batch([
      this.#db
        .prepare(
          `DELETE FROM comments WHERE id = ? AND status = ?
             AND NOT EXISTS (SELECT 1 FROM comments r WHERE r.parent_id = comments.id)`,
        )
        .bind(id, status),
      this.#countApproved(postId, -isApproved(status)),
    ]);
    return (result?.meta.changes ?? 0) > 0;
  }

  /** Yalnızca bir önceki sorgu satır değiştirdiyse sayar. */
  #countApproved(postId: string, delta: number): D1PreparedStatement {
    return this.#db
      .prepare(
        `INSERT INTO post_stats (post_id, comments_approved)
         SELECT ?1, MAX(?2, 0) WHERE changes() > 0
         ON CONFLICT (post_id) DO UPDATE SET comments_approved = MAX(comments_approved + ?2, 0)`,
      )
      .bind(postId, delta);
  }
}

function isApproved(status: CommentStatus): number {
  return status === 'approved' ? 1 : 0;
}
