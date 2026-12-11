import { postSeriesSchema, slugify, slugSchema } from '@cfblog/core';
import { parse } from 'yaml';
import { z } from 'zod';
import type { Importer, ImportedPost, ImportFile } from './importer.ts';
import { markdownImages } from './markdown-images.ts';

const FRONT_MATTER = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/;
const DATE_PREFIX = /^(\d{4}-\d{2}-\d{2})[-_]+/;
const LANGUAGE_SUFFIX = /\.[a-z]{2}$/;

const text = z.string().trim().catch('');
const list = z
  .union([z.array(z.coerce.string()), z.string().transform((value) => value.split(','))])
  .transform((items) => items.map((item) => item.trim()).filter(Boolean))
  .catch([]);
const date = z
  .union([z.string(), z.date()])
  .transform((value) => new Date(value))
  .refine((value) => !Number.isNaN(value.getTime()))
  .transform((value) => value.toISOString())
  .nullable()
  .catch(null);

/** Hugo, Jekyll ve Astro'nun ortak alanları. Bilinmeyen alanlar yok sayılır. */
const frontMatterSchema = z.object({
  title: text,
  slug: text,
  date,
  description: text,
  excerpt: text,
  draft: z.boolean().catch(false),
  categories: list,
  tags: list,
  // Hugo'da seri bir listedir.
  series: z.union([z.string(), z.array(z.string()).transform(([first = '']) => first)]).catch(''),
  series_order: z.number().catch(1),
  cover: text,
  image: text,
  coverAlt: text,
  featuredImageAlt: text,
});

/** Başında YAML bilgileri olabilen Markdown dosyaları; görseller yanlarındaki dosyalardır. */
export const markdownImporter: Importer = {
  name: 'markdown',
  async read(files) {
    const byPath = new Map(files.map((file) => [file.path, file]));
    const posts: ImportedPost[] = [];
    const errors: string[] = [];
    for (const { path, file } of files) {
      if (!/\.(md|markdown)$/i.test(path)) continue;
      try {
        posts.push(readPost(path, await file.text(), byPath));
      } catch (error) {
        errors.push(`${path}: ${error instanceof Error ? error.message : 'okunamadı.'}`);
      }
    }
    return { posts, errors };
  },
};

export function readPost(
  path: string,
  source: string,
  files: ReadonlyMap<string, ImportFile>,
): ImportedPost {
  const raw = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (raw.startsWith('+++\n')) throw new Error('TOML bilgileri desteklenmiyor, YAML kullanın.');
  const block = FRONT_MATTER.exec(raw);
  const fields = frontMatterSchema.parse(readYaml(block?.[1] ?? ''));
  const body = splitTitle(block ? raw.slice(block[0].length) : raw);
  const name = fileName(path);
  const title = fields.title || body.title || name.replace(DATE_PREFIX, '');

  const images = new Map<string, ImportFile>();
  const warnings: string[] = [];
  for (const { href } of markdownImages(body.content)) {
    // Başka bir sitedeki veya kitaplıktaki görsel olduğu gibi kalır.
    if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) continue;
    const file = findFile(path, href, files);
    if (file) images.set(href, file);
    else warnings.push(`Görsel bulunamadı: ${href}`);
  }
  const coverPath = fields.cover || fields.image;
  const cover = coverPath === '' ? null : findFile(path, coverPath, files);
  if (coverPath !== '' && !cover) warnings.push(`Kapak bulunamadı: ${coverPath}`);

  return {
    title: title.slice(0, 300),
    slug: slugSchema.safeParse(fields.slug).success
      ? fields.slug
      : slugify(name.replace(DATE_PREFIX, '')) || slugify(title),
    excerpt: (fields.excerpt || fields.description).slice(0, 1000),
    contentMd: body.content,
    publishedAt: fields.date ?? dateInName(name),
    isDraft: fields.draft,
    categories: fields.categories,
    tags: fields.tags,
    series:
      postSeriesSchema.safeParse({ name: fields.series, part: fields.series_order }).data ?? null,
    cover,
    coverAlt: fields.coverAlt || fields.featuredImageAlt,
    images,
    warnings,
  };
}

function readYaml(source: string): Readonly<Record<string, unknown>> {
  let value: unknown;
  try {
    value = parse(source);
  } catch (error) {
    throw new Error('Başındaki bilgiler okunamadı.', { cause: error });
  }
  return typeof value === 'object' && value !== null ? { ...value } : {};
}

/** Yazı "# Başlık" ile başlıyorsa başlığı ayırır; sayfada iki kez görünmesin. */
function splitTitle(body: string): { title: string; content: string } {
  const match = /^\s*# +(.+?)[ #]*(?:\n|$)/.exec(body);
  return {
    title: match?.[1]?.trim() ?? '',
    content: (match ? body.slice(match[0].length) : body).trim(),
  };
}

/** `blog/yazi/index.tr.md` için `yazi`, `blog/yazi.md` için de `yazi`. */
function fileName(path: string): string {
  const parts = path.split('/');
  const name = (parts.pop() ?? '').replace(/\.\w+$/, '').replace(LANGUAGE_SUFFIX, '');
  return /^_?index$/.test(name) ? (parts.pop() ?? name) : name;
}

function dateInName(name: string): string | null {
  return date.parse(DATE_PREFIX.exec(name)?.[1] ?? null);
}

function findFile(
  from: string,
  href: string,
  files: ReadonlyMap<string, ImportFile>,
): ImportFile | null {
  const clean = decode(href.replace(/[?#].*$/, ''));
  if (!clean.startsWith('/')) return files.get(resolvePath(from, clean)) ?? null;
  // Site kökünden verilen yol, seçilen klasörün neresinde olduğu bilinmeden aranır.
  return [...files.values()].find(({ path }) => `/${path}`.endsWith(clean)) ?? null;
}

function resolvePath(from: string, relative: string): string {
  const parts = from.split('/').slice(0, -1);
  for (const part of relative.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return parts.join('/');
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
