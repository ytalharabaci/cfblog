import {
  type SettingsReader,
  type SettingsWriter,
  type SiteSettings,
  siteSettingsSchema,
} from '@cfblog/core';
import { z } from 'zod';

const KEYS = Object.keys(siteSettingsSchema.shape);
const rowSchema = z.object({ key: z.string(), value: z.string() });

/** Her ayar ayrı bir satırda JSON olarak durur; eksik olanlar varsayılanı alır. */
export class D1SettingsRepository implements SettingsReader, SettingsWriter {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  async get(): Promise<SiteSettings> {
    const { results } = await this.#db
      .prepare(
        `SELECT key, value FROM site_settings WHERE key IN (${KEYS.map(() => '?').join(', ')})`,
      )
      .bind(...KEYS)
      .all();
    const rows = results.map((row) => rowSchema.parse(row));
    return siteSettingsSchema.parse(
      Object.fromEntries(rows.map(({ key, value }) => [key, JSON.parse(value)])),
    );
  }

  async save(settings: SiteSettings): Promise<void> {
    const now = new Date().toISOString();
    await this.#db.batch(
      Object.entries(settings).map(([key, value]) =>
        this.#db
          .prepare(
            `INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          )
          .bind(key, JSON.stringify(value), now),
      ),
    );
  }
}
