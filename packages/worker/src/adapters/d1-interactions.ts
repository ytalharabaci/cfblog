import {
  type InteractionTarget,
  type InteractionTargets,
  type LikeStore,
  postTypeSchema,
} from '@cfblog/core';
import { z } from 'zod';

const flagSchema = z
  .number()
  .nullable()
  .transform((value) => (value === null ? null : value === 1));
const targetSchema = z.object({
  id: z.string(),
  type: postTypeSchema,
  slug: z.string(),
  title: z.string(),
  publishedAt: z.string(),
  commentsEnabled: flagSchema,
  likesEnabled: flagSchema,
});

export class D1InteractionTargets implements InteractionTargets {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  async find(postId: string): Promise<InteractionTarget | null> {
    const row = await this.#db
      .prepare(
        `SELECT id, type, slug, title, published_at AS publishedAt,
           comments_enabled AS commentsEnabled, likes_enabled AS likesEnabled
         FROM posts WHERE id = ? AND status = 'published'`,
      )
      .bind(postId)
      .first();
    return row ? targetSchema.parse(row) : null;
  }
}

const COUNT = 'SELECT likes FROM post_stats WHERE post_id = ?';

export class D1Likes implements LikeStore {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  async count(postId: string): Promise<number> {
    return (await this.#db.prepare(COUNT).bind(postId).first<number>('likes')) ?? 0;
  }

  async add(postId: string, visitorHash: string, at: string): Promise<number> {
    const results = await this.#db.batch<{ likes: number }>([
      this.#db
        .prepare('INSERT OR IGNORE INTO likes (post_id, visitor_hash, created_at) VALUES (?, ?, ?)')
        .bind(postId, visitorHash, at),
      // Yalnızca yukarıdaki sorgu yeni bir satır eklediyse sayar.
      this.#db
        .prepare(
          `INSERT INTO post_stats (post_id, likes) SELECT ?, 1 WHERE changes() > 0
           ON CONFLICT (post_id) DO UPDATE SET likes = likes + 1`,
        )
        .bind(postId),
      this.#db.prepare(COUNT).bind(postId),
    ]);
    return results[2]?.results[0]?.likes ?? 0;
  }
}
