import { UnavailableError } from '@cfblog/core';

export interface Migration {
  readonly version: number;
  readonly statements: readonly string[];
}

const LOCK_KEY = 'migration_lock';
const VERSION_KEY = 'schema_version';
const LOCK_TIMEOUT_MS = 60_000;
// Ücretsiz planda bir çağrı D1'e en fazla 50 sorgu gönderebilir; her deneme iki sorgudur.
const LOCK_ATTEMPTS = 10;
const LOCK_PAUSE_MS = 500;

const sqlFiles = import.meta.glob<string>('../../../../migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export function bundledMigrations(): readonly Migration[] {
  return Object.entries(sqlFiles)
    .map(([path, sql]) => ({
      version: Number(/(\d+)_[^/]*\.sql$/.exec(path)?.[1]),
      statements: splitStatements(sql),
    }))
    .sort((a, b) => a.version - b.version);
}

/** Migration dosyalarında tetikleyici ve metin içinde `;` kullanılmaz. */
function splitStatements(sql: string): readonly string[] {
  return sql
    .replace(/--.*$/gm, '')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

/** Eksik migration'ları uygular. Güncel veritabanında tek bir okuma yapar. */
export async function migrate(
  db: D1Database,
  migrations: readonly Migration[] = bundledMigrations(),
  lockPauseMs = LOCK_PAUSE_MS,
): Promise<void> {
  const latest = migrations.at(-1)?.version ?? 0;
  if ((await currentVersion(db)) >= latest) return;

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS site_settings
         (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    )
    .run();

  const owner = crypto.randomUUID();
  for (let attempt = 1; !(await acquireLock(db, owner)); attempt += 1) {
    if (attempt === LOCK_ATTEMPTS) {
      throw new UnavailableError('Veritabanı güncelleniyor, birazdan tekrar deneyin.');
    }
    // Panel açılırken birkaç istek birden gelir; kilidi alamayanlar ilkinin bitmesini bekler.
    await new Promise((resolve) => setTimeout(resolve, lockPauseMs));
    if ((await currentVersion(db)) >= latest) return;
  }
  try {
    // Kilit alınana kadar başka bir Worker işi bitirmiş olabilir.
    const from = await currentVersion(db);
    for (const { version, statements } of migrations.filter((m) => m.version > from)) {
      await db.batch([
        ...statements.map((statement) => db.prepare(statement)),
        db
          .prepare(
            `INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          )
          .bind(VERSION_KEY, String(version), new Date().toISOString()),
      ]);
    }
  } finally {
    await db
      .prepare('DELETE FROM site_settings WHERE key = ? AND value = ?')
      .bind(LOCK_KEY, owner)
      .run();
  }
}

async function currentVersion(db: D1Database): Promise<number> {
  try {
    const value = await db
      .prepare('SELECT value FROM site_settings WHERE key = ?')
      .bind(VERSION_KEY)
      .first<string>('value');
    return Number(value ?? 0);
  } catch (error) {
    if (error instanceof Error && error.message.includes('no such table')) return 0;
    throw error;
  }
}

/** Yarıda kalmış bir kilit süresi dolunca devralınır. */
async function acquireLock(db: D1Database, owner: string): Promise<boolean> {
  const now = Date.now();
  const { meta } = await db
    .prepare(
      `INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
       WHERE updated_at < ?`,
    )
    .bind(
      LOCK_KEY,
      owner,
      new Date(now).toISOString(),
      new Date(now - LOCK_TIMEOUT_MS).toISOString(),
    )
    .run();
  return meta.changes === 1;
}
