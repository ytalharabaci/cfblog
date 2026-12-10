import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { backup, restore, restoreStatements } from '../src/backup.ts';
import { install } from '../src/install.ts';
import { bytes, publish, setup } from './fake.ts';

const KEY = `media/2026/12/${crypto.randomUUID()}`;
const media = { id: 'm1', r2_base_key: KEY, variants_json: '[{"width":480,"height":270}]' };
const manifest = { name: 'tema', version: '1.0.0', engine: '*', type: 'theme' };
const packages = { name: 'tema', version: '1.0.0', manifest_json: JSON.stringify(manifest) };
const settings = [
  { key: 'schema_version', value: '3' },
  { key: 'title', value: '"Blog"' },
];

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'cfblog-test-'));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

async function installed() {
  const fake = await setup();
  await install(fake.deps, { dryRun: false });
  fake.account.tables.set('site_settings', settings);
  fake.account.tables.set('posts', []);
  fake.account.calls.length = 0;
  return fake;
}

describe('yedek', () => {
  it('içeriği indirir ve boş kuruluma geri yükler', async () => {
    const { deps, account } = await installed();
    const posts = Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, title: `Yazı ${i}` }));
    account.tables.set('posts', posts).set('media', [media]).set('packages', [packages]);
    account.objects.get('cfblog-media')?.set(`${KEY}-480.webp`, bytes('resim'));
    account.objects.get('cfblog')?.set('themes/tema/1.0.0/package.zip', bytes('zip'));
    await backup(deps, folder);
    expect(account.changes).toEqual([]);
    expect(await readFile(join(folder, 'gorseller', `${KEY}-480.webp`), 'utf8')).toBe('resim');

    const target = await installed();
    await restore(target.deps, folder);
    expect(target.account.objects.get('cfblog-media')?.get(`${KEY}-480.webp`)).toEqual(
      bytes('resim'),
    );
    expect(target.account.objects.get('cfblog')?.has('themes/tema/1.0.0/package.zip')).toBe(true);
    expect(target.account.changes.at(-1)).toBe('runSql');
    const sql = target.account.sql;
    expect(sql.filter((text) => text.includes('INTO posts'))).toHaveLength(60);
    expect(sql.filter((text) => text.includes('INTO site_settings'))).toHaveLength(1);
  });

  it('dolu klasöre yazmaz, içerik varken geri yüklemez', async () => {
    const { deps, account, web } = await installed();
    await backup(deps, folder);
    await expect(backup(deps, folder)).rejects.toThrow('Klasör boş olmalı');

    account.tables.set('posts', [{ id: 'p' }]);
    await expect(restore(deps, folder)).rejects.toThrow('içerik var');
    account.tables.set('posts', []);
    await publish(account, web, {});
    await expect(restore(deps, folder)).rejects.toThrow('içerik var');
    account.tables.delete('deploys');
    account.tables.set('site_settings', [{ key: 'schema_version', value: '9' }]);
    await expect(restore(deps, folder)).rejects.toThrow('başka bir cfblog sürümünden');
    await expect(restore(deps, join(folder, 'yok'))).rejects.toThrow('geçerli bir yedek yok');
    expect(account.changes).toEqual([]);
  });

  it('geri yükleme SQL’i veriyi aynen kurar', async () => {
    const db = new DatabaseSync(':memory:');
    const migrations = join(import.meta.dirname, '..', '..', '..', 'migrations');
    for (const file of (await readdir(migrations)).sort()) {
      db.exec(await readFile(join(migrations, file), 'utf8'));
    }
    // 10.000'inci karakter bir emojinin ortasına denk gelir.
    const long = `x${'😀'.repeat(15_000)}'; DROP TABLE posts; --`;
    const post = {
      id: "p'1",
      type: 'post',
      slug: 'a',
      title: 'Iğdır',
      excerpt: '',
      content_md: long,
      cover_media_id: null,
      status: 'draft',
      published_at: null,
      updated_at: '2026-01-01T00:00:00.000Z',
      version: 3,
      comments_enabled: null,
      likes_enabled: 0,
      meta_json: '{}',
    };
    const term = (id: string, parent_id: string | null) => ({
      id,
      taxonomy: 'category',
      slug: id,
      name: id,
      parent_id,
      description: '',
    });
    const tables = { terms: [term('alt', 'ust'), term('ust', null)], posts: [post] };
    const statements = restoreStatements({ tables });
    expect(statements.every((text) => text.length < 100_000)).toBe(true);
    // Yarıda kalıp tekrarlanırsa da aynı sonucu vermeli.
    for (let i = 0; i < 2; i += 1) db.exec(statements.join('\n'));
    expect({ ...db.prepare('SELECT * FROM posts').get() }).toEqual(post);
    expect(db.prepare('SELECT parent_id FROM terms WHERE id = ?').get('alt')).toEqual({
      parent_id: 'ust',
    });
    expect(() => restoreStatements({ tables: { posts: [{ 'id) --': 'x' }] } })).toThrow('sütun');
  });
});
