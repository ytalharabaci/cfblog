import type { PendingRecord, PendingVersion, ScheduledPost, ScheduleStore } from '@cfblog/core';
import { z } from 'zod';

const pendingSchema = z.object({
  id: z.string(),
  postId: z.string(),
  postVersion: z.number(),
  publishAt: z.string(),
  baseDeployId: z.string().nullable(),
  versionId: z.string(),
  filesChanged: z.number(),
  problem: z.string().nullable(),
  postTitle: z.string(),
  isCurrent: z.number().transform((value) => value === 1),
});
const postSchema = z.object({
  id: z.string(),
  title: z.string(),
  version: z.number(),
  publishAt: z.string(),
});

export class D1ScheduleStore implements ScheduleStore {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  async pending(): Promise<readonly PendingRecord[]> {
    const { results } = await this.#db
      .prepare(
        `SELECT v.id, v.post_id AS postId, v.post_version AS postVersion, v.publish_at AS publishAt,
           v.base_deploy_id AS baseDeployId, v.version_id AS versionId,
           v.files_changed AS filesChanged, v.problem, p.title AS postTitle,
           (p.status = 'scheduled' AND p.version = v.post_version) AS isCurrent
         FROM pending_versions v JOIN posts p ON p.id = v.post_id
         ORDER BY v.publish_at, v.created_at`,
      )
      .all();
    return results.map((row) => pendingSchema.parse(row));
  }

  async scheduledPosts(): Promise<readonly ScheduledPost[]> {
    const { results } = await this.#db
      .prepare(
        `SELECT id, title, version, published_at AS publishAt
         FROM posts WHERE status = 'scheduled' ORDER BY published_at, id`,
      )
      .all();
    return results.map((row) => postSchema.parse(row));
  }

  async add(version: PendingVersion, createdAt: string): Promise<void> {
    await this.#db
      .prepare(
        `INSERT INTO pending_versions (id, post_id, post_version, publish_at, base_deploy_id,
           version_id, files_changed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        version.id,
        version.postId,
        version.postVersion,
        version.publishAt,
        version.baseDeployId,
        version.versionId,
        version.filesChanged,
        createdAt,
      )
      .run();
  }

  async clear(): Promise<void> {
    await this.#db.prepare('DELETE FROM pending_versions').run();
  }

  async setProblem(id: string, problem: string): Promise<void> {
    await this.#db
      .prepare('UPDATE pending_versions SET problem = ? WHERE id = ?')
      .bind(problem, id)
      .run();
  }

  async complete({ id, postId }: PendingVersion, finishedAt: string): Promise<void> {
    await this.#db.batch([
      this.#db
        .prepare(
          `UPDATE deploys SET status = 'success', finished_at = ?, error = NULL WHERE id = ?`,
        )
        .bind(finishedAt, id),
      // Sürüm artar ki panelde açık kalmış bir düzenleme bunu fark etsin.
      this.#db
        .prepare(
          `UPDATE posts SET status = 'published', version = version + 1
           WHERE id = ? AND status = 'scheduled'`,
        )
        .bind(postId),
      this.#db.prepare('DELETE FROM pending_versions WHERE id = ?').bind(id),
    ]);
  }
}
