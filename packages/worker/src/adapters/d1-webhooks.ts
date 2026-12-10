import type { CreatedWebhook, Webhook, WebhookStore } from '@cfblog/core';

/** Her webhook bütün olayları alır. */
const ALL_EVENTS = '*';

export class D1Webhooks implements WebhookStore {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  async list(): Promise<readonly Webhook[]> {
    return (await this.targets()).map(({ id, url }) => ({ id, url }));
  }

  async targets(): Promise<readonly CreatedWebhook[]> {
    const { results } = await this.#db
      .prepare('SELECT id, url, secret FROM webhooks WHERE event = ? AND active = 1')
      .bind(ALL_EVENTS)
      .all<{ id: string; url: string; secret: string }>();
    return results;
  }

  async insert({ id, url, secret }: CreatedWebhook): Promise<void> {
    await this.#db
      .prepare('INSERT INTO webhooks (id, event, url, secret) VALUES (?, ?, ?, ?)')
      .bind(id, ALL_EVENTS, url, secret)
      .run();
  }

  async delete(id: string): Promise<void> {
    await this.#db.prepare('DELETE FROM webhooks WHERE id = ?').bind(id).run();
  }
}
