import { type Media, type MediaReader, mediaSchema, type MediaWriter } from '@cfblog/core';
import { runBatch } from './d1-errors.ts';

export class D1MediaRepository implements MediaReader, MediaWriter {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  async getById(id: string): Promise<Media | null> {
    const row = await this.#db
      .prepare(
        `SELECT id, r2_base_key AS baseKey, mime, width, height, variants_json AS variants, alt, fallback,
           created_at AS createdAt
         FROM media WHERE id = ?`,
      )
      .bind(id)
      .first();
    if (!row) return null;
    return mediaSchema.parse({ ...row, variants: JSON.parse(String(row['variants'])) as unknown });
  }

  async insert(media: Media): Promise<void> {
    await runBatch(this.#db, [
      this.#db
        .prepare(
          `INSERT INTO media (id, r2_base_key, mime, width, height, variants_json, alt, fallback,
             created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          media.id,
          media.baseKey,
          media.mime,
          media.width,
          media.height,
          JSON.stringify(media.variants),
          media.alt,
          media.fallback,
          media.createdAt,
        ),
    ]);
  }

  async updateAlt(id: string, alt: string): Promise<void> {
    await this.#db.prepare('UPDATE media SET alt = ? WHERE id = ?').bind(alt, id).run();
  }

  async delete(id: string): Promise<void> {
    await this.#db.prepare('DELETE FROM media WHERE id = ?').bind(id).run();
  }
}
