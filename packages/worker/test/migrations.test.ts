import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { D1SettingsRepository } from '../src/adapters/d1-settings-repository.ts';
import { bundledMigrations, migrate } from '../src/adapters/migrations.ts';

const db = env.DB;

async function dropEverything(): Promise<void> {
  const { results } = await db
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'
       ORDER BY rowid DESC`,
    )
    .all<{ name: string }>();
  await db.batch([
    db.prepare('PRAGMA defer_foreign_keys = on'),
    ...results.map(({ name }) => db.prepare(`DROP TABLE "${name}"`)),
  ]);
}

const setting = (key: string) =>
  db.prepare('SELECT value FROM site_settings WHERE key = ?').bind(key).first<string>('value');

const lockAt = (date: Date) =>
  db
    .prepare("INSERT INTO site_settings VALUES ('migration_lock', 'baska-worker', ?)")
    .bind(date.toISOString())
    .run();

beforeEach(async () => {
  await dropEverything();
});

describe('migrate', () => {
  it('boş veritabanını son sürüme getirir ve kilidi bırakır', async () => {
    await migrate(db);
    expect(await setting('schema_version')).toBe(String(bundledMigrations().at(-1)?.version));
    expect(await setting('migration_lock')).toBeNull();
    await migrate(db);
  });

  it('yalnızca eksik olanları uygular', async () => {
    const v1 = { version: 1, statements: ['CREATE TABLE a (x)'] };
    const v2 = { version: 2, statements: ['CREATE TABLE b (x)'] };
    await migrate(db, [v1]);
    await migrate(db, [v1, v2]);
    expect(await setting('schema_version')).toBe('2');
  });

  it('hatalı migration iz bırakmaz ve kilidi bırakır', async () => {
    const broken = { version: 1, statements: ['CREATE TABLE a (x)', 'BOZUK SQL'] };
    await expect(migrate(db, [broken])).rejects.toThrow();
    expect(await setting('schema_version')).toBeNull();
    expect(await setting('migration_lock')).toBeNull();
    await migrate(db, [{ version: 1, statements: ['CREATE TABLE a (x)'] }]);
  });

  it('aynı anda gelen istekler ilkinin bitmesini bekler', async () => {
    await Promise.all(Array.from({ length: 5 }, () => migrate(db, bundledMigrations(), 20)));
    expect(await setting('schema_version')).toBe(String(bundledMigrations().at(-1)?.version));
    expect(await setting('migration_lock')).toBeNull();
  });

  it('kilit başkasındayken çalışmaz, eskimiş kilidi devralır', async () => {
    await migrate(db, [{ version: 1, statements: [] }]);
    await lockAt(new Date());
    const v2 = [{ version: 2, statements: ['CREATE TABLE c (x)'] }];
    await expect(migrate(db, v2, 1)).rejects.toMatchObject({ code: 'unavailable' });

    await db.prepare("DELETE FROM site_settings WHERE key = 'migration_lock'").run();
    await lockAt(new Date(Date.now() - 120_000));
    await migrate(db, v2);
    expect(await setting('schema_version')).toBe('2');
  });
});

describe('D1SettingsRepository', () => {
  it('kayıtlı değerleri varsayılanlarla birleştirir', async () => {
    await migrate(db);
    await db
      .prepare("INSERT INTO site_settings VALUES ('title', ?, '')")
      .bind(JSON.stringify('Blogum'))
      .run();
    expect(await new D1SettingsRepository(db).get()).toMatchObject({
      title: 'Blogum',
      language: 'tr',
    });
  });
});
