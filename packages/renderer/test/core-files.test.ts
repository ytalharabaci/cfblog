import { BUILT_IN_THEMES } from '@cfblog/core';
import { gzipSync } from 'node:zlib';
import { createBlocks } from '@cfblog/blocks';
import { loadBlockStyles } from '@cfblog/blocks/node';
import { type IslandBundle, bundleIslands } from '@cfblog/islands/node';
import { loadBuiltInTheme } from '@cfblog/themes/node';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildSite, type BuiltSite } from '../src/index.ts';
import { THEME_INIT_SCRIPT } from '../src/tags/content-tags.ts';
import { makePost, makeSnapshot, NOW, rawHtml } from './fixtures.ts';

let bundle: IslandBundle;
let site: BuiltSite;
beforeAll(async () => {
  bundle = await bundleIslands();
  site = await buildSite(
    makeSnapshot({
      posts: [
        makePost('duz', { contentMd: 'Düz yazı' }),
        makePost('kodlu', { contentMd: '```ts\na\n```\n\n:::tabs\n@tab a\nb\n:::' }),
        makePost('kutulu', { contentMd: ':::not\na\n:::' }),
      ],
    }),
    {
      theme: await loadBuiltInTheme('minimal'),
      sanitizer: rawHtml,
      blocks: createBlocks({ language: 'tr', highlight: async () => null }),
      core: { blockStyles: await loadBlockStyles(), ...bundle },
      now: NOW,
    },
  );
});

const text = (path: string) => String(site.files.get(path) ?? '');
const head = (path: string) => text(path).split('</head>')[0] ?? '';
const gzip = (content: string) => gzipSync(content).length;

describe('çekirdek dosyaları', () => {
  it('sayfa yalnızca kullandığı island ve stili ister; istenen her dosya yayındadır', () => {
    const plain = [...head('blog/duz/index.html').matchAll(/\/_core\/(\w+)/g)];
    expect(plain.map(([, name]) => name)).toEqual([
      'visit',
      'reading',
      'share',
      'search',
      'loader',
    ]);
    expect(head('index.html')).not.toContain('modulepreload');
    expect(head('blog/kutulu/index.html')).toMatch(/_core\/blocks\.\w+\.css/);
    const names = [
      ...head('blog/kodlu/index.html').matchAll(/modulepreload"[^>]*data-island="(\w+)"/g),
    ];
    expect(names.map(([, name]) => name).sort()).toEqual(['code', 'reading', 'share', 'tabs']);

    for (const [path] of site.files) {
      if (!path.endsWith('.html')) continue;
      for (const [, url = ''] of text(path).matchAll(/(?:href|src)="(\/_core\/[^"]+)"/g)) {
        expect(site.files.has(url.slice(1)), url).toBe(true);
      }
    }
  });

  it('arama sayfası dizine eklenmez, kendi island dosyasını yükler', () => {
    expect(head('search/index.html')).toContain('content="noindex"');
    expect(head('search/index.html')).toContain('data-island="search"');
    expect(text('search/index.html')).toContain('<form class="search-box" role="search"');
    expect(text('sitemap.xml')).not.toContain('/search/');
  });

  it('arama kutusu üst menüdedir, scripti sayfayla birlikte indirilmez', () => {
    expect(text('index.html')).toContain('<div class="site-search" data-island="search">');
    expect(head('index.html')).toContain('<link rel="cfblog-island"');
    expect(text('search/index.html')).not.toContain('class="site-search"');
  });

  it('performans bütçesi aşılmaz', () => {
    const themeJs = text([...site.files.keys()].find((path) => path.endsWith('/theme.js')) ?? '');
    expect(themeJs).not.toBe('');
    const baseJs =
      gzip(bundle.loader) + gzip(bundle.visit) + gzip(themeJs) + gzip(THEME_INIT_SCRIPT);
    expect(gzip(bundle.loader)).toBeLessThan(2 * 1024);
    expect(baseJs).toBeLessThan(6 * 1024);

    for (const name of ['comments', 'like']) {
      expect(gzip(bundle.islands[name] ?? ''), name).toBeLessThan(4 * 1024);
    }
    const css = [...site.files].filter(([path]) => path.endsWith('.css'));
    const cssSize = css.reduce((sum, [, content]) => sum + gzip(String(content)), 0);
    expect(css.length).toBe(2);
    expect(cssSize).toBeLessThan(25 * 1024);
    expect(gzip(bundle.islands['search'] ?? '')).toBeLessThan(12 * 1024);
  });

  it.each(BUILT_IN_THEMES)('%s teması bütçeye sığar', async (name) => {
    const { assets } = await loadBuiltInTheme(name);
    const total = (extension: string) =>
      [...assets]
        .filter(([file]) => file.endsWith(extension))
        .reduce((sum, [, content]) => sum + gzip(String(content)), 0);
    const shared = gzip(bundle.loader) + gzip(bundle.visit) + gzip(THEME_INIT_SCRIPT);
    expect(total('.js') + shared).toBeLessThan(6 * 1024);
    expect(total('.css') + gzip(await loadBlockStyles())).toBeLessThan(25 * 1024);
    for (const [file, content] of assets) {
      if (file.endsWith('.woff2')) expect(content.length).toBeLessThan(60 * 1024);
    }
  });
});
