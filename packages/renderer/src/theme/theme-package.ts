import { hashFile, type PackageManifest, packageManifestSchema } from '@cfblog/core';
import { z } from 'zod';
import { CORE_MESSAGES } from './core-messages.ts';

const localeSchema = z.record(z.string(), z.string());

type FileContent = string | Uint8Array<ArrayBuffer>;
type Templates = Readonly<Record<string, string>>;

/** Bir tema veya eklentinin dosyaları. */
export interface SitePackage {
  readonly manifest: PackageManifest;
  /** Anahtar: `templates/` veya `partials/` altındaki, uzantısız ad. */
  readonly templates: Templates;
  /** Eklentinin sayfaya eklediği parçalar: `head`, `post_end`… */
  readonly slots: Templates;
  /** Eklentinin içerik blokları. */
  readonly blocks: Templates;
  readonly assets: ReadonlyMap<string, FileContent>;
  readonly locales: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly screenshot: Uint8Array<ArrayBuffer> | null;
}

/** Temanın ana stili. Tema ve eklenti ayarları bunun sonuna yazılır. */
const MAIN_CSS = 'theme.css';
/** Varsayılan temanın stilini koruyup sonuna ekleme yapmak isteyen temalar için. */
const EXTEND_CSS = 'extend.css';

const EXTENSIONS = /\.(?:liquid|json|css|js|woff2|webp|avif|svg|png)$/;

/** Paketteki dosya yolu güvenli ve izinli mi? Yol geçişi (`..`) kabul edilmez. */
export function isAllowedPackageFile(path: string): boolean {
  return (
    path.length <= 200 &&
    /^[\w@-][\w.@-]*(?:\/[\w@-][\w.@-]*)*$/.test(path) &&
    EXTENSIONS.test(path)
  );
}

/** Paketin içindeki dosyaları çözer; dosyaların nereden geldiğini bilmez. */
export function parsePackage(files: ReadonlyMap<string, FileContent>): SitePackage {
  const manifestFile = files.get('theme.json') ?? files.get('plugin.json');
  if (manifestFile === undefined) throw new Error('Pakette theme.json veya plugin.json yok.');
  const parsed = packageManifestSchema.safeParse(parseJson(manifestFile));
  if (!parsed.success) {
    throw new Error(`Paket bilgileri geçersiz: ${z.prettifyError(parsed.error)}`);
  }
  const manifest = parsed.data;
  if (files.has('theme.json') !== (manifest.type === 'theme')) {
    throw new Error('Temanın bilgileri theme.json, eklentininki plugin.json dosyasında olmalı.');
  }

  const templates: Record<string, string> = {};
  const slots: Record<string, string> = {};
  const blocks: Record<string, string> = {};
  const assets = new Map<string, FileContent>();
  const locales: Record<string, Record<string, string>> = {};
  for (const [path, content] of files) {
    const [, folder, name = ''] = /^(\w+)\/(.+)$/.exec(path) ?? [];
    const template = /^(.+)\.liquid$/.exec(name)?.[1];
    const locale = /^([\w-]+)\.json$/.exec(name)?.[1];
    if (folder === 'assets') assets.set(name, content);
    else if (folder === 'locales' && locale) {
      locales[locale] = localeSchema.parse(parseJson(content));
    } else if (template) {
      if (folder === 'templates' || folder === 'partials') templates[template] = asText(content);
      else if (folder === 'slots') slots[template] = asText(content);
      else if (folder === 'blocks') blocks[template] = asText(content);
    }
  }
  for (const name of Object.keys(manifest.blocks)) {
    if (blocks[name] === undefined) throw new Error(`Pakette blocks/${name}.liquid yok.`);
  }
  const screenshot = files.get('screenshot.webp');
  return {
    manifest,
    templates,
    slots,
    blocks,
    assets,
    locales,
    screenshot: screenshot instanceof Uint8Array ? screenshot : null,
  };
}

/** Temada olmayan şablon, metin ve dosyaları varsayılan temadan tamamlar. */
export function extendTheme(theme: SitePackage, base: SitePackage): SitePackage {
  const assets = new Map([...base.assets, ...theme.assets]);
  const extension = assets.get(EXTEND_CSS);
  assets.delete(EXTEND_CSS);
  if (extension !== undefined) {
    assets.set(MAIN_CSS, `${asText(assets.get(MAIN_CSS) ?? '')}\n${asText(extension)}`);
  }
  const languages = new Set([...Object.keys(base.locales), ...Object.keys(theme.locales)]);
  return {
    ...theme,
    templates: { ...base.templates, ...theme.templates },
    assets,
    locales: Object.fromEntries(
      [...languages].map((key) => [key, { ...base.locales[key], ...theme.locales[key] }]),
    ),
  };
}

/** Paketin yayınlanacak dosyaları ve adresleri. */
export interface MountedPackage {
  readonly pkg: SitePackage;
  /** `/_theme/<ad>/<sürüm>-<özet>/`: dosyalar değişince adres de değişir, süresiz önbelleklenir. */
  readonly basePath: string;
  /** Anahtar: başında `/` olmayan dosya yolu. */
  readonly files: ReadonlyMap<string, FileContent>;
}

export async function mountPackage(pkg: SitePackage, extraCss = ''): Promise<MountedPackage> {
  const assets = new Map(pkg.assets);
  if (extraCss) assets.set(MAIN_CSS, `${asText(assets.get(MAIN_CSS) ?? '')}\n${extraCss}`);

  const hashes = await Promise.all(
    [...assets].map(async ([name, content]) => `${name} ${await hashFile(name, asBytes(content))}`),
  );
  const digest = await hashFile('x', asBytes(hashes.sort().join('\n')));
  const { name, version } = pkg.manifest;
  const basePath = `/_theme/${name}/${version}-${digest.slice(0, 8)}/`;
  return {
    pkg,
    basePath,
    files: new Map([...assets].map(([file, content]) => [basePath.slice(1) + file, content])),
  };
}

/** Dosyaların içindeki stillerin tamamı; dosya yükleyemeyen önizleme sayfasına gömülür. */
export function stylesOf(files: ReadonlyMap<string, FileContent>): string {
  return [...files]
    .filter(([name]) => name.endsWith('.css'))
    .map(([, content]) => asText(content))
    .join('\n');
}

function parseJson(content: FileContent): unknown {
  return JSON.parse(asText(content));
}

function asText(content: FileContent): string {
  return typeof content === 'string' ? content : new TextDecoder().decode(content);
}

function asBytes(content: FileContent): Uint8Array<ArrayBuffer> {
  return typeof content === 'string' ? new TextEncoder().encode(content) : content;
}

export type Translate = (key: string, params?: Readonly<Record<string, unknown>>) => string;

export function createTranslator({ locales }: SitePackage, language: string): Translate {
  const base = language.split('-')[0] ?? language;
  const chain = [
    locales[language],
    locales[base],
    CORE_MESSAGES[base],
    locales['en'],
    CORE_MESSAGES['en'],
  ];
  return (key, params = {}) => {
    const message = chain.find((locale) => locale?.[key] !== undefined)?.[key] ?? key;
    return message.replace(/\{(\w+)\}/g, (match, name: string) =>
      name in params ? String(params[name]) : match,
    );
  };
}
