const PAGE_SIZE = 20;
const COMMENT_PAGE_SIZE = 200;

const flag = (column: string) =>
  `json(CASE ${column} WHEN 1 THEN 'true' WHEN 0 THEN 'false' ELSE 'null' END)`;

/**
 * Derleme verisini hazır JSON metni olarak verir. JSON'u D1 kurar, Worker ayrıştırmaz:
 * yüzlerce uzun yazı 10 ms'lik CPU sınırını aşardı. Doğrulamayı derleyen tarayıcı yapar.
 */
export class D1SiteExport {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  /** Yayındaki yazılar; istenirse zamanlanmış olanlarla birlikte. */
  async posts(after: string, withScheduled: boolean): Promise<string> {
    const statuses = withScheduled ? `'published', 'scheduled'` : `'published'`;
    const { results } = await this.#db
      .prepare(
        `SELECT id, json_object(
           'id', id, 'type', type, 'slug', slug, 'title', title, 'excerpt', excerpt,
           'contentMd', content_md, 'coverMediaId', cover_media_id, 'status', status,
           'publishedAt', published_at, 'updatedAt', updated_at, 'version', version,
           'commentsEnabled', ${flag('comments_enabled')}, 'likesEnabled', ${flag('likes_enabled')},
           'meta', json(meta_json),
           'termIds', json((SELECT json_group_array(term_id) FROM post_terms WHERE post_id = posts.id))
         ) AS json
         FROM posts WHERE status IN (${statuses}) AND id > ? ORDER BY id LIMIT ${PAGE_SIZE + 1}`,
      )
      .bind(after)
      .all<{ id: string; json: string }>();
    return jsonPage(results, PAGE_SIZE);
  }

  async approvedComments(after: string): Promise<string> {
    const { results } = await this.#db
      .prepare(
        `SELECT id, json_object(
           'id', id, 'postId', post_id, 'parentId', parent_id, 'authorName', author_name,
           'content', content_text, 'createdAt', created_at, 'approvedAt', approved_at
         ) AS json
         FROM comments WHERE status = 'approved' AND id > ?
         ORDER BY id LIMIT ${COMMENT_PAGE_SIZE + 1}`,
      )
      .bind(after)
      .all<{ id: string; json: string }>();
    return jsonPage(results, COMMENT_PAGE_SIZE);
  }

  async media(): Promise<string> {
    const { results } = await this.#db
      .prepare(
        `SELECT json_object('id', id, 'baseKey', r2_base_key, 'mime', mime, 'width', width,
           'height', height, 'variants', json(variants_json), 'alt', alt, 'fallback', fallback,
           'createdAt', created_at
         ) AS json
         FROM media ORDER BY created_at DESC`,
      )
      .all<{ json: string }>();
    return jsonArray(results);
  }

  async redirects(): Promise<string> {
    const { results } = await this.#db
      .prepare(
        `SELECT json_object('fromPath', from_path, 'toPath', to_path, 'code', code) AS json
         FROM redirects ORDER BY from_path`,
      )
      .all<{ json: string }>();
    return jsonArray(results);
  }
}

function jsonPage(
  rows: readonly { readonly id: string; readonly json: string }[],
  size: number,
): string {
  const items = rows.slice(0, size);
  const next = rows.length > size ? (items.at(-1)?.id ?? null) : null;
  return `{"items":${jsonArray(items)},"next":${JSON.stringify(next)}}`;
}

function jsonArray(rows: readonly { readonly json: string }[]): string {
  return `[${rows.map(({ json }) => json).join(',')}]`;
}
