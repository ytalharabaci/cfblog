import {
  ConflictError,
  decodePostCursor,
  encodePostCursor,
  NEW_POST_VERSION,
  type Page,
  type Post,
  type PostDraft,
  type PostQuery,
  type PostReader,
  type PostRevision,
  postRevisionSchema,
  type PostSaveEffects,
  postSchema,
  type PostSummary,
  postSummarySchema,
  type PostType,
  type PostWriter,
  readSeries,
  type Redirect,
} from '@cfblog/core';
import { z } from 'zod';
import { runBatch } from './d1-errors.ts';

const SUMMARY_COLUMNS = `id, type, slug, title, excerpt, cover_media_id AS coverMediaId,
  status, published_at AS publishedAt, updated_at AS updatedAt, version,
  comments_enabled AS commentsEnabled, likes_enabled AS likesEnabled, meta_json AS meta`;

const POST_COLUMNS = `${SUMMARY_COLUMNS}, content_md AS contentMd,
  (SELECT json_group_array(term_id) FROM
    (SELECT term_id FROM post_terms WHERE post_id = posts.id ORDER BY term_id)) AS termIds`;

/** Yazı hâlâ beklenen sürümdeyse doğrudur. Parametreler: yazı kimliği, sürüm. */
const AT_VERSION = 'EXISTS (SELECT 1 FROM posts WHERE id = ? AND version = ?)';

type Row = Record<string, unknown>;

export class D1PostRepository implements PostReader, PostWriter {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  async getById(id: string): Promise<Post | null> {
    const row = await this.#db
      .prepare(`SELECT ${POST_COLUMNS} FROM posts WHERE id = ?`)
      .bind(id)
      .first<Row>();
    return row ? toPost(row) : null;
  }

  async getBySlug(type: PostType, slug: string): Promise<Post | null> {
    const row = await this.#db
      .prepare(`SELECT ${POST_COLUMNS} FROM posts WHERE type = ? AND slug = ?`)
      .bind(type, slug)
      .first<Row>();
    return row ? toPost(row) : null;
  }

  async list(query: PostQuery): Promise<Page<PostSummary>> {
    const conditions: string[] = [];
    const params: unknown[] = [];
    const where = (condition: string, ...values: unknown[]) => {
      conditions.push(condition);
      params.push(...values);
    };
    if (query.type !== undefined) where('type = ?', query.type);
    if (query.status !== undefined) where('status = ?', query.status);
    if (query.cursor !== undefined) {
      const cursor = decodePostCursor(query.cursor);
      where('(updated_at, id) < (?, ?)', cursor.updatedAt, cursor.id);
    }
    const { results } = await this.#db
      .prepare(
        `SELECT ${SUMMARY_COLUMNS} FROM posts
         ${conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''}
         ORDER BY updated_at DESC, id DESC LIMIT ?`,
      )
      .bind(...params, query.limit + 1)
      .all<Row>();

    const items = results.slice(0, query.limit).map(toSummary);
    const last = items.at(-1);
    return {
      items,
      nextCursor: last && results.length > query.limit ? encodePostCursor(last) : null,
    };
  }

  async listRevisions(postId: string, limit: number): Promise<readonly PostRevision[]> {
    const { results } = await this.#db
      .prepare(
        `SELECT id, post_id AS postId, title, content_md AS contentMd,
           created_at AS createdAt
         FROM post_revisions WHERE post_id = ? ORDER BY created_at DESC LIMIT ?`,
      )
      .bind(postId, limit)
      .all<Row>();
    return results.map((row) => postRevisionSchema.parse(row));
  }

  /**
   * Hepsi tek işlemde (batch) çalışır. Güncellemede yan etkiler yazının kendisinden önce
   * yazılır: o anda sürüm hâlâ eskidir, bu yüzden `AT_VERSION` geç kalan kaydı güvenle eler.
   */
  async save(
    draft: PostDraft,
    expectedVersion: number,
    effects: PostSaveEffects = {},
  ): Promise<Post> {
    const isNew = expectedVersion === NEW_POST_VERSION;
    const version = expectedVersion + 1;
    const guardVersion = isNew ? version : expectedVersion;
    const related = [
      ...this.#saveTerms(draft, guardVersion),
      ...(effects.revision ? [this.#saveRevision(effects.revision, guardVersion)] : []),
      ...(effects.redirect ? this.#saveRedirect(effects.redirect, draft.id, guardVersion) : []),
    ];
    const statements = isNew
      ? [...this.#insert(draft, version), ...related]
      : [...related, this.#update(draft, expectedVersion)];

    const results = await runBatch(this.#db, statements);
    if (!isNew && results.at(-1)?.meta.changes !== 1) {
      throw new ConflictError('Yazı siz düzenlerken değiştirilmiş.');
    }
    return { ...draft, termIds: [...draft.termIds].sort(), version };
  }

  #insert(draft: PostDraft, version: number): D1PreparedStatement[] {
    return [
      this.#db
        .prepare(
          `INSERT INTO posts (type, slug, title, excerpt, content_md, cover_media_id,
             status, published_at, updated_at, comments_enabled, likes_enabled, meta_json, version, id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(...columnValues(draft), version, draft.id),
      this.#db.prepare('INSERT INTO post_stats (post_id) VALUES (?)').bind(draft.id),
    ];
  }

  #update(draft: PostDraft, expectedVersion: number): D1PreparedStatement {
    return this.#db
      .prepare(
        `UPDATE posts SET type = ?, slug = ?, title = ?, excerpt = ?, content_md = ?,
           cover_media_id = ?, status = ?, published_at = ?, updated_at = ?,
           comments_enabled = ?, likes_enabled = ?, meta_json = ?, version = ?
         WHERE id = ? AND version = ?`,
      )
      .bind(...columnValues(draft), expectedVersion + 1, draft.id, expectedVersion);
  }

  #saveTerms(draft: PostDraft, guardVersion: number): D1PreparedStatement[] {
    const termIds = JSON.stringify(draft.termIds);
    return [
      this.#db
        .prepare(
          `DELETE FROM post_terms WHERE post_id = ?
             AND term_id NOT IN (SELECT value FROM json_each(?)) AND ${AT_VERSION}`,
        )
        .bind(draft.id, termIds, draft.id, guardVersion),
      this.#db
        .prepare(
          `INSERT OR IGNORE INTO post_terms (post_id, term_id)
           SELECT ?, value FROM json_each(?) WHERE ${AT_VERSION}`,
        )
        .bind(draft.id, termIds, draft.id, guardVersion),
    ];
  }

  #saveRevision(revision: PostRevision, guardVersion: number): D1PreparedStatement {
    return this.#db
      .prepare(
        `INSERT INTO post_revisions (id, post_id, title, content_md, created_at)
         SELECT ?, ?, ?, ?, ? WHERE ${AT_VERSION}`,
      )
      .bind(
        revision.id,
        revision.postId,
        revision.title,
        revision.contentMd,
        revision.createdAt,
        revision.postId,
        guardVersion,
      );
  }

  #saveRedirect(redirect: Redirect, postId: string, guardVersion: number): D1PreparedStatement[] {
    const { fromPath, toPath, code } = redirect;
    return [
      this.#db
        .prepare(`UPDATE redirects SET to_path = ? WHERE to_path = ? AND ${AT_VERSION}`)
        .bind(toPath, fromPath, postId, guardVersion),
      this.#db
        .prepare(
          `INSERT INTO redirects (from_path, to_path, code) SELECT ?, ?, ? WHERE ${AT_VERSION}
           ON CONFLICT (from_path) DO UPDATE SET to_path = excluded.to_path, code = excluded.code`,
        )
        .bind(fromPath, toPath, code, postId, guardVersion),
      // Yeni adres artık gerçek bir sayfa; oradan başka yere yönlendirme kalmamalı.
      this.#db
        .prepare(`DELETE FROM redirects WHERE from_path = ? AND ${AT_VERSION}`)
        .bind(toPath, postId, guardVersion),
    ];
  }
}

/** `#insert` ve `#update` içindeki kolon sırasıyla aynıdır. */
function columnValues(draft: PostDraft): unknown[] {
  const flag = (value: boolean | null) => (value === null ? null : Number(value));
  return [
    draft.type,
    draft.slug,
    draft.title,
    draft.excerpt,
    draft.contentMd,
    draft.coverMediaId,
    draft.status,
    draft.publishedAt,
    draft.updatedAt,
    flag(draft.commentsEnabled),
    flag(draft.likesEnabled),
    JSON.stringify(draft.meta),
  ];
}

function flags(row: Row): Row {
  const flag = (value: unknown) => (typeof value === 'number' ? value === 1 : value);
  return {
    ...row,
    commentsEnabled: flag(row['commentsEnabled']),
    likesEnabled: flag(row['likesEnabled']),
  };
}

function parseJson(value: unknown): unknown {
  return JSON.parse(String(value));
}

function toSummary(row: Row): PostSummary {
  const series = readSeries(z.record(z.string(), z.unknown()).parse(parseJson(row['meta'])));
  return postSummarySchema.parse({ ...flags(row), series });
}

function toPost(row: Row): Post {
  return postSchema.parse({
    ...flags(row),
    meta: parseJson(row['meta']),
    termIds: parseJson(row['termIds']),
  });
}
