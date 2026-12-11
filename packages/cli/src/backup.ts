import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import {
  isMediaFileKey,
  mediaFallbackSchema,
  mediaFileKeys,
  mediaFileMime,
  mediaVariantSchema,
  packageFileKey,
  packageManifestSchema,
} from '@cfblog/core';
import { z } from 'zod';
import {
  CliError,
  type CloudflareAccount,
  MEDIA_BUCKET,
  PRIVATE_BUCKET,
  type Row,
} from './account.ts';
import { inParallel } from './in-parallel.ts';
import type { Deps } from './install.ts';
import { latestDeployId, tableNames } from './store.ts';
import { findInstalled } from './update.ts';

/** Yabancı anahtarlar bozulmasın diye bu sırayla geri yüklenir. */
const TABLES = [
  'site_settings',
  'media',
  'terms',
  'posts',
  'post_revisions',
  'post_terms',
  'post_stats',
  'comments',
  'likes',
  'redirects',
  'packages',
  'webhooks',
] as const;
/** Kuruluma özgü kayıtlar; yedeklenmez. */
const OWN_SETTINGS = ['schema_version', 'migration_lock'];
const PAGE_SIZE = 25;
const PARALLEL = 4;

const rowSchema = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));
const backupSchema = z.object({
  schemaVersion: z.string(),
  createdAt: z.string(),
  tables: z.record(z.string(), z.array(rowSchema)),
});
type Backup = z.infer<typeof backupSchema>;

const DATA_FILE = 'veritabani.json';
const MEDIA_FOLDER = 'gorseller';
const PACKAGE_FOLDER = 'paketler';

/** Bütün içeriği bu bilgisayardaki bir klasöre indirir. */
export async function backup(
  { account, prompter, web }: Deps,
  target: string | undefined,
): Promise<void> {
  const { databaseId } = await findInstalled(account);
  const createdAt = web.now().toISOString();
  const folder = resolve(target ?? `cfblog-yedek-${createdAt.slice(0, 19).replace(/[T:]/g, '-')}`);
  await mkdir(folder, { recursive: true });
  if ((await readdir(folder)).length > 0) throw new CliError(`Klasör boş olmalı: ${folder}`);

  const tables: Record<string, readonly Row[]> = {};
  for (const table of TABLES) tables[table] = await readTable(account, databaseId, table);
  const schemaVersion = await readSchemaVersion(account, databaseId);
  const data = { schemaVersion, createdAt, tables };
  await writeFile(join(folder, DATA_FILE), JSON.stringify(data, null, 1), { mode: 0o600 });
  prompter.say(`✓ Veritabanı: ${tables['posts']?.length ?? 0} yazı ve sayfa`);

  const missing: string[] = [];
  const download = async (bucket: string, key: string, file: string) => {
    const bytes = await account.getObject(bucket, key);
    if (bytes === null) {
      missing.push(key);
      return;
    }
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes);
  };
  const media = mediaKeys(tables['media'] ?? []);
  await inParallel(media, PARALLEL, (key) =>
    download(MEDIA_BUCKET, key, join(folder, MEDIA_FOLDER, key)),
  );
  prompter.say(`✓ Görseller: ${media.length} dosya`);
  const packages = packageKeys(tables['packages'] ?? []);
  await inParallel(packages, PARALLEL, (key) =>
    download(PRIVATE_BUCKET, key, join(folder, PACKAGE_FOLDER, key)),
  );
  if (packages.length > 0) prompter.say(`✓ Tema ve eklentiler: ${packages.length} dosya`);
  for (const key of missing) prompter.say(`! Depoda bulunamadı: ${key}`);
  prompter.say(
    `\nYedek hazır: ${folder}\nİçinde yorum yazanların e-postaları ve webhook anahtarları var. ` +
      'Başkasıyla paylaşmayın.',
  );
}

/** Yedeği boş bir kuruluma yükler. */
export async function restore({ account, prompter, web }: Deps, source: string | undefined) {
  if (source === undefined)
    throw new CliError('Yedek klasörünü yazın: npx cfblog restore <klasör>');
  const folder = resolve(source);
  const data = await readBackup(folder);
  const { databaseId, host } = await findInstalled(account);

  // Tabloları ilk istekte Worker kurar.
  await web.fetch(`https://${host}/api/hit`, { method: 'POST' }).catch(() => null);
  if (!(await tableNames(account, databaseId)).includes('posts')) {
    throw new CliError('Veritabanı henüz hazır değil. Birkaç dakika sonra yeniden deneyin.');
  }
  const [count] = await account.query(databaseId, 'SELECT COUNT(*) AS n FROM posts');
  if (count?.['n'] !== 0 || (await latestDeployId(account, databaseId)) !== null) {
    throw new CliError('Bu blogda içerik var. Yedek yalnızca boş bir kuruluma yüklenir.');
  }
  if ((await readSchemaVersion(account, databaseId)) !== data.schemaVersion) {
    throw new CliError('Yedek başka bir cfblog sürümünden. O sürümü kurup yeniden deneyin.');
  }

  const media = mediaKeys(data.tables['media'] ?? []);
  const packages = packageKeys(data.tables['packages'] ?? []);
  prompter.say(
    `Yüklenecek: ${data.tables['posts']?.length ?? 0} yazı ve sayfa, ${media.length} görsel dosyası.`,
  );
  if (!(await prompter.confirm('Devam edilsin mi?'))) {
    throw new CliError('Vazgeçildi. Hiçbir şey değiştirilmedi.');
  }
  // Veritabanı en son: dosyalar yarıda kalırsa kurulum hâlâ boştur, yeniden denenebilir.
  const upload = async (bucket: string, key: string, file: string, type: string) => {
    const bytes = await readFile(file).catch(() => null);
    if (bytes === null) prompter.say(`! Yedekte yok: ${key}`);
    else await account.putObject(bucket, key, new Uint8Array(bytes), type);
  };
  await inParallel(media, PARALLEL, (key) =>
    upload(MEDIA_BUCKET, key, join(folder, MEDIA_FOLDER, key), mediaFileMime(key) ?? ''),
  );
  await inParallel(packages, PARALLEL, (key) =>
    upload(PRIVATE_BUCKET, key, join(folder, PACKAGE_FOLDER, key), 'application/zip'),
  );
  prompter.say('✓ Dosyalar');
  await account.runSql(databaseId, restoreStatements(data));
  prompter.say(
    `✓ Veritabanı\n\nSon adım: https://${host}/admin/#/settings sayfasında site ve görsel ` +
      'adresini denetleyip "Siteyi yayınla" deyin.',
  );
}

async function readTable(
  account: CloudflareAccount,
  databaseId: string,
  table: string,
): Promise<readonly Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const page = await account.query(
      databaseId,
      `SELECT * FROM ${table} ORDER BY 1, 2 LIMIT ${PAGE_SIZE} OFFSET ${rows.length}`,
    );
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return table === 'site_settings'
    ? rows.filter(({ key }) => !OWN_SETTINGS.includes(String(key)))
    : rows;
}

async function readSchemaVersion(account: CloudflareAccount, databaseId: string): Promise<string> {
  const [row] = await account.query(
    databaseId,
    `SELECT value FROM site_settings WHERE key = 'schema_version'`,
  );
  return String(row?.['value'] ?? '');
}

async function readBackup(folder: string): Promise<Backup> {
  try {
    return backupSchema.parse(JSON.parse(await readFile(join(folder, DATA_FILE), 'utf8')));
  } catch (error) {
    throw new CliError(`Bu klasörde geçerli bir yedek yok: ${folder}`, { cause: error });
  }
}

/** Yedek dosyası elle değiştirilmiş olabilir; yollar doğrulanmadan kullanılmaz. */
function mediaKeys(rows: readonly Row[]): readonly string[] {
  const variants = z.array(mediaVariantSchema);
  return rows.flatMap((row) =>
    mediaFileKeys({
      baseKey: String(row['r2_base_key']),
      width: Number(row['width']),
      variants: variants.parse(JSON.parse(String(row['variants_json']))),
      fallback: mediaFallbackSchema.nullable().catch(null).parse(row['fallback']),
    }).filter(isMediaFileKey),
  );
}

function packageKeys(rows: readonly Row[]): readonly string[] {
  return rows.map((row) => {
    const manifest = packageManifestSchema.parse(JSON.parse(String(row['manifest_json'])));
    return packageFileKey(manifest.name, manifest.version);
  });
}

/** D1'de bir komut en çok 100 KB olabilir; uzun metinler parça parça eklenir. */
const CHUNKS = /[\s\S]{1,10000}/gu;
/** Anahtarı iki sütun olan tablolar; ötekilerde ilk sütun yeterlidir. */
const PAIR_KEYS: readonly string[] = ['post_terms', 'likes', 'packages'];

export function restoreStatements({ tables }: Pick<Backup, 'tables'>): readonly string[] {
  return TABLES.flatMap((table) => {
    const rows = tables[table] ?? [];
    // Üst kategori veya yorum, kendisine bağlı olandan önce eklenmeli.
    const sorted = parentsFirst(rows);
    return sorted
      .filter((row) => table !== 'site_settings' || !OWN_SETTINGS.includes(String(row['key'])))
      .flatMap((row) => insertRow(table, row));
  });
}

function insertRow(table: string, row: Row): readonly string[] {
  const entries = Object.entries(row);
  for (const [name] of entries) {
    if (!/^[a-z_0-9]+$/.test(name)) throw new CliError(`Yedekte geçersiz sütun adı: ${name}`);
  }
  const names = entries.map(([name]) => name);
  const values = entries.map(([, value]) =>
    literal(typeof value === 'string' ? (chunks(value)[0] ?? '') : value),
  );
  // Yarıda kalıp tekrarlanırsa satırlar çoğalmaz, metinler iki kez eklenmez.
  const insert = `INSERT OR REPLACE INTO ${table} (${names.join(', ')}) VALUES (${values.join(', ')});`;
  const keys = entries.slice(0, PAIR_KEYS.includes(table) ? 2 : 1);
  const where = keys.map(([name, value]) => `${name} = ${literal(value)}`).join(' AND ');
  const rest = entries.flatMap(([name, value]) =>
    typeof value === 'string'
      ? chunks(value)
          .slice(1)
          .map(
            (part) => `UPDATE ${table} SET ${name} = ${name} || ${literal(part)} WHERE ${where};`,
          )
      : [],
  );
  return [insert, ...rest];
}

/** Metin onaltılık yazılır; içindeki tırnak ve noktalı virgüller komutu bozamaz. */
function literal(value: string | number | null): string {
  if (value === null) return 'NULL';
  if (typeof value === 'number') return String(value);
  return value === '' ? "''" : `CAST(X'${Buffer.from(value, 'utf8').toString('hex')}' AS TEXT)`;
}

/** Emoji gibi çift birimli karakterler ortadan bölünmez. */
function chunks(text: string): readonly string[] {
  return text.match(CHUNKS) ?? [];
}

function parentsFirst(rows: readonly Row[]): readonly Row[] {
  const waiting = new Map(rows.map((row) => [row['id'], row]));
  if (!rows.some((row) => row['parent_id'])) return rows;
  const sorted: Row[] = [];
  const visit = (row: Row) => {
    if (!waiting.delete(row['id'] ?? null)) return;
    const parent = waiting.get(row['parent_id'] ?? null);
    if (parent) visit(parent);
    sorted.push(row);
  };
  rows.forEach(visit);
  return sorted;
}
