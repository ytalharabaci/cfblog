import type { DeployLog, DeployStart } from '@cfblog/core';

const LATEST = `SELECT id FROM deploys WHERE status = 'success' ORDER BY finished_at DESC LIMIT 1`;

export class D1DeployLog implements DeployLog {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  latestId(): Promise<string | null> {
    return this.#db.prepare(LATEST).first<string>('id');
  }

  /**
   * Denetim ve kayıt tek sorgudadır; iki yayın aynı anda başlayamaz. Yarıda kalmış bir
   * zamanlanmış yayın aynı kimlikle yeniden başlatılabilir.
   */
  async begin(start: DeployStart): Promise<boolean> {
    const { meta } = await this.#db
      .prepare(
        `INSERT INTO deploys (id, kind, status, files_changed, started_at)
         SELECT ?, ?, 'running', ?, ?
         WHERE (${LATEST}) IS ?
           AND NOT EXISTS
             (SELECT 1 FROM deploys WHERE status = 'running' AND started_at > ?)
         ON CONFLICT (id) DO UPDATE SET
           status = 'running', started_at = excluded.started_at, finished_at = NULL, error = NULL
         WHERE deploys.status <> 'success'`,
      )
      .bind(
        start.id,
        start.kind,
        start.filesChanged,
        start.startedAt,
        start.baseDeployId,
        start.staleBefore,
      )
      .run();
    return meta.changes > 0;
  }

  async finish(id: string, finishedAt: string, error: string | null): Promise<void> {
    await this.#db
      .prepare('UPDATE deploys SET status = ?, finished_at = ?, error = ? WHERE id = ?')
      .bind(error === null ? 'success' : 'failed', finishedAt, error, id)
      .run();
  }
}
