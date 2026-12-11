import { type Term, type TermReader, termSchema, type TermWriter } from '@cfblog/core';
import { runBatch } from './d1-errors.ts';

const COLUMNS = 'id, taxonomy, slug, name, parent_id AS parentId, description';

export class D1TermRepository implements TermReader, TermWriter {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  async getById(id: string): Promise<Term | null> {
    const row = await this.#db
      .prepare(`SELECT ${COLUMNS} FROM terms WHERE id = ?`)
      .bind(id)
      .first();
    return row ? termSchema.parse(row) : null;
  }

  async list(): Promise<readonly Term[]> {
    const { results } = await this.#db
      .prepare(`SELECT ${COLUMNS} FROM terms ORDER BY position, name`)
      .all();
    return results.map((row) => termSchema.parse(row));
  }

  async save(term: Term): Promise<void> {
    await runBatch(this.#db, [
      this.#db
        .prepare(
          `INSERT INTO terms (id, taxonomy, slug, name, parent_id, description, position)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, CASE ?2 WHEN 'category' THEN
             (SELECT COALESCE(MAX(position) + 1, 0) FROM terms WHERE taxonomy = 'category')
             ELSE 0 END)
           ON CONFLICT (id) DO UPDATE SET slug = excluded.slug, name = excluded.name,
             parent_id = excluded.parent_id, description = excluded.description`,
        )
        .bind(term.id, term.taxonomy, term.slug, term.name, term.parentId, term.description),
    ]);
  }

  async reorder(ids: readonly string[]): Promise<void> {
    await runBatch(
      this.#db,
      ids.map((id, index) =>
        this.#db.prepare('UPDATE terms SET position = ? WHERE id = ?').bind(index, id),
      ),
    );
  }

  async delete(id: string): Promise<void> {
    await this.#db.prepare('DELETE FROM terms WHERE id = ?').bind(id).run();
  }
}
