import {
  type PackageManifest,
  type PackageReader,
  type PackageWriter,
  type StoredPackage,
  storedPackageSchema,
} from '@cfblog/core';
import { runBatch } from './d1-errors.ts';

export class D1Packages implements PackageReader, PackageWriter {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  async list(): Promise<readonly StoredPackage[]> {
    const { results } = await this.#db
      .prepare(
        `SELECT manifest_json AS manifest, created_at AS createdAt
         FROM packages ORDER BY name, version`,
      )
      .all<{ manifest: string; createdAt: string }>();
    return results.map((row) =>
      storedPackageSchema.parse({ ...row, manifest: JSON.parse(row.manifest) as unknown }),
    );
  }

  async has(name: string, version: string): Promise<boolean> {
    const row = await this.#db
      .prepare('SELECT 1 FROM packages WHERE name = ? AND version = ?')
      .bind(name, version)
      .first();
    return row !== null;
  }

  async insert(manifest: PackageManifest, createdAt: string): Promise<void> {
    await runBatch(this.#db, [
      this.#db
        .prepare(
          'INSERT INTO packages (name, version, manifest_json, created_at) VALUES (?, ?, ?, ?)',
        )
        .bind(manifest.name, manifest.version, JSON.stringify(manifest), createdAt),
    ]);
  }

  async delete(name: string, version: string): Promise<void> {
    await this.#db
      .prepare('DELETE FROM packages WHERE name = ? AND version = ?')
      .bind(name, version)
      .run();
  }
}
