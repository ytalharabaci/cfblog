import {
  packageManifestSchema,
  settingValue,
  siteSettingsSchema,
  supportsEngine,
} from '@cfblog/core';
import { createBlocks } from '@cfblog/blocks';
import { loadBuiltInTheme } from '@cfblog/themes/node';
import { describe, expect, it } from 'vitest';
import {
  buildSite,
  createImageFinder,
  createPluginSet,
  extendTheme,
  isAllowedPackageFile,
  parsePackage,
  type SitePackage,
} from '../src/index.ts';
import { makePost, makeSnapshot, makeTerm, NOW, rawHtml } from './fixtures.ts';

const minimal = await loadBuiltInTheme('minimal');
const settingsWith = (changes: object) =>
  siteSettingsSchema.parse({ title: 'Test', mediaBaseUrl: 'https://m.ornek.com', ...changes });
const cover = {
  id: 'kapak',
  baseKey: 'media/2026/01/00000000-0000-4000-8000-000000000000',
  mime: 'image/webp' as const,
  width: 960,
  height: 540,
  variants: [{ width: 960, height: 540 }],
  alt: 'Göl "kıyısı"',
  fallback: null,
  createdAt: NOW.toISOString(),
};

async function build(theme: SitePackage, settings: object = {}, plugins: SitePackage[] = []) {
  const snapshot = makeSnapshot({
    settings: settingsWith(settings),
    media: [cover],
    terms: [makeTerm('rehber')],
    posts: [
      makePost('bir', {
        coverMediaId: 'kapak',
        termIds: ['rehber'],
        contentMd: 'Önce\n\n::galeri{ad="<b>x</b>" sutun=3}\n\nSonra',
      }),
      makePost('iki'),
    ],
  });
  const set = await createPluginSet(plugins, snapshot.settings, createImageFinder(snapshot));
  const site = await buildSite(snapshot, {
    theme,
    plugins: set,
    blocks: createBlocks({ language: 'tr', highlight: async () => null, plugins: set }),
    sanitizer: rawHtml,
    now: NOW,
  });
  const find = (end: string) =>
    String([...site.files].find(([path]) => path.endsWith(end))?.[1] ?? '');
  return { site, find };
}

const plugin = parsePackage(
  new Map([
    [
      'plugin.json',
      JSON.stringify({
        name: 'galeri',
        version: '1.0.0',
        engine: '^0.1.0',
        type: 'plugin',
        settings: { renk: { type: 'color', label: 'Renk', default: '#000000' } },
        blocks: { galeri: { label: 'Galeri', fields: { ad: { label: 'Ad' } } } },
      }),
    ],
    ['blocks/galeri.liquid', '<div class="galeri">{{ block.ad }}/{{ block.sutun }}</div>'],
    ['slots/head.liquid', `<link rel="stylesheet" href="{{ 'g.css' | asset_url }}">`],
    ['slots/post_end.liquid', '<p>{{ post.title }} bitti</p>'],
    ['assets/g.css', '.galeri{color:var(--galeri-renk)}'],
  ]),
);

describe('paket dosyaları', () => {
  it.each(['theme.json', 'templates/post.liquid', 'assets/img/a-1.webp'])('%s izinli', (path) => {
    expect(isAllowedPackageFile(path)).toBe(true);
  });
  it.each([
    '../a.css',
    'a/../b.css',
    '/a.css',
    'a\\b.css',
    '.git/a.json',
    'a.php',
    'a.html',
    'a//b.css',
  ])('%s yasak', (path) => {
    expect(isAllowedPackageFile(path)).toBe(false);
  });

  it('eksik veya bozuk paketi reddeder', () => {
    const files = (manifest: string, name = 'theme.json') => new Map([[name, manifest]]);
    expect(() => parsePackage(new Map())).toThrow('yok');
    expect(() => parsePackage(files('{'))).toThrow();
    expect(() => parsePackage(files('{"name":"../x"}'))).toThrow('geçersiz');
    const theme = JSON.stringify({ name: 'x', version: '1.0.0', engine: '*', type: 'theme' });
    expect(() => parsePackage(files(theme, 'plugin.json'))).toThrow('theme.json');
  });

  it.each([
    ['^0.1.0', true],
    ['^0.1.5', false],
    ['^0.2.0', false],
    ['^1.0.0', false],
    ['>=0.0.9', true],
    ['0.1.0', true],
    ['0.0.9', false],
    ['*', true],
    ['> 0', false],
  ])('engine %s → %s', (range, expected) => {
    expect(supportsEngine(range, '0.1.0')).toBe(expected);
  });
});

describe('tema', () => {
  it('eksik şablonları varsayılan temadan alır, stilini sonuna ekler', async () => {
    const mini = parsePackage(
      new Map([
        [
          'theme.json',
          JSON.stringify({ name: 'mini', version: '1.0.0', engine: '*', type: 'theme' }),
        ],
        ['templates/404.liquid', 'benim 404'],
        ['assets/extend.css', '.ek{}'],
      ]),
    );
    const { site, find } = await build(extendTheme(mini, minimal));
    expect(site.files.get('404.html')).toBe('benim 404');
    expect(find('blog/bir/index.html')).toContain('/_theme/mini/1.0.0-');
    expect(find('/theme.css')).toMatch(/--measure[^]*\.ek\{\}/);
  });

  it('ayarlar CSS değişkeni olur ve dosya adresini değiştirir', async () => {
    const plain = await build(minimal);
    const custom = await build(minimal, {
      packageSettings: { minimal: { accent: '#123456', measure: 72, scale: '9;}body{' } },
    });
    expect(plain.find('/theme.css')).not.toContain('--theme-accent:');
    expect(custom.find('/theme.css')).toContain('--theme-accent: #123456;\n--theme-measure: 72ch;');
    expect(custom.find('/theme.css')).not.toContain('body{');
    const path = ({ site }: typeof plain) => [...site.files.keys()].find((p) => p.endsWith('.css'));
    expect(path(plain)).not.toBe(path(custom));
  });

  it('uymayan kayıtlı değer yerine varsayılanı kullanır', () => {
    const { settings } = packageManifestSchema.parse(minimal.manifest);
    const measure = settings['measure'];
    if (!measure) throw new Error('ayar yok');
    expect(settingValue(measure, 500)).toBe(68);
    expect(settingValue(measure, '70')).toBe(68);
  });

  it('dergi kapak görselini, dokümantasyon konu menüsünü gösterir', async () => {
    const dergi = await build(await loadBuiltInTheme('dergi'));
    expect(dergi.find('index.html')).toContain('alt="Göl &#34;kıyısı&#34;"');
    expect(dergi.find('blog/bir/index.html')).toContain('og:image');
    const docs = await build(await loadBuiltInTheme('dokumantasyon'));
    expect(docs.find('blog/bir/index.html')).toContain(
      '<a href="/blog/bir/" aria-current="page">Yazı bir</a>',
    );
  });
});

describe('eklenti', () => {
  it('blok, sayfa parçası ve dosya ekler', async () => {
    const { site, find } = await build(minimal, {}, [plugin]);
    const html = find('blog/bir/index.html');
    expect(html).toContain('<div class="galeri">&lt;b&gt;x&lt;/b&gt;/3</div>');
    expect(html).toContain('<div class="widgets"><p>Yazı bir bitti</p></div>');
    const url = /href="\/(_theme\/galeri\/[^"]+)"/.exec(html)?.[1] ?? '';
    expect(site.files.has(url)).toBe(true);
  });

  it('kapalıyken bloğu düz metin kalır', async () => {
    const { find } = await build(minimal);
    expect(find('blog/bir/index.html')).not.toContain('class="galeri"');
    expect(find('blog/bir/index.html')).not.toContain('widgets');
  });
});
