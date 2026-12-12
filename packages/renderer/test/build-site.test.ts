import { loadBuiltInTheme } from '@cfblog/themes/node';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildSite,
  type BuildOptions,
  headersFile,
  renderPostPage,
  type SiteSnapshot,
  type SitePackage,
} from '../src/index.ts';
import { THEME_INIT_SCRIPT } from '../src/tags/content-tags.ts';
import { makePost, makeSnapshot, makeTerm, NOW, rawHtml } from './fixtures.ts';

let theme: SitePackage;
beforeAll(async () => {
  theme = await loadBuiltInTheme('minimal');
});

async function build(snapshot: SiteSnapshot, options: Partial<BuildOptions> = {}) {
  const { files, headers, redirects } = await buildSite(snapshot, {
    theme,
    sanitizer: rawHtml,
    now: NOW,
    ...options,
  });
  const text = (path: string) => {
    const content = files.get(path);
    if (typeof content !== 'string') throw new Error(`${path} yok`);
    return content;
  };
  return { files, text, headers, redirects };
}

const HOSTILE = `</script><script>alert("x")</script>&'`;

describe('buildSite', () => {
  it('yalnızca yayındaki yazıları derler', async () => {
    const { files, text } = await build(
      makeSnapshot({
        posts: [
          makePost('acik'),
          makePost('taslak', { status: 'draft' }),
          makePost('cop', { status: 'trashed' }),
          makePost('zamanli', { status: 'scheduled' }),
          makePost('gelecek', { publishedAt: '2026-07-01T00:00:00.000Z' }),
        ],
      }),
    );
    expect(files.has('blog/acik/index.html')).toBe(true);
    for (const hidden of ['taslak', 'cop', 'zamanli', 'gelecek']) {
      expect(files.has(`blog/${hidden}/index.html`)).toBe(false);
      for (const output of [
        'feed.xml',
        'atom.xml',
        'sitemap.xml',
        'llms.txt',
        'search-index.json',
        'index.html',
      ]) {
        expect(text(output), output).not.toContain(hidden);
      }
    }
  });

  it('listeleri sayfalar', async () => {
    const { files, text } = await build(
      makeSnapshot({
        posts: ['a', 'b', 'c'].map((id) => makePost(id, { termIds: ['t'] })),
        terms: [makeTerm('t'), makeTerm('bos')],
      }),
    );
    expect(files.has('page/2/index.html')).toBe(true);
    expect(files.has('page/3/index.html')).toBe(false);
    expect(files.has('category/t/page/2/index.html')).toBe(true);
    expect(files.has('category/bos/index.html')).toBe(false);
    expect(text('index.html')).toContain('rel="next" href="/page/2/"');
    expect(text('page/2/index.html')).toContain('rel="prev" href="/"');
  });

  it('boş sitede de ana sayfa üretir', async () => {
    const { text } = await build(makeSnapshot());
    expect(text('index.html')).toContain('Henüz yazı yok.');
    expect(text('404.html')).toContain('content="noindex"');
  });

  it('kullanıcı metnini tüm çıktılarda kaçışlar', async () => {
    const base = makeSnapshot();
    const { files, text } = await build({
      ...base,
      settings: {
        ...base.settings,
        title: HOSTILE,
        description: HOSTILE,
        authorName: HOSTILE,
        menus: { header: [{ label: HOSTILE, url: '/"><script>' }] },
      },
      posts: [makePost('a', { title: HOSTILE, excerpt: HOSTILE, termIds: ['t'] })],
      terms: [makeTerm('t', { name: HOSTILE, description: HOSTILE })],
    });
    for (const path of files.keys()) {
      if (path.endsWith('.html')) expect(text(path), path).not.toContain('<script>alert');
      if (path.endsWith('.xml')) expect(text(path), path).not.toContain('<script>alert');
    }
    const jsonLd = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(
      text('blog/a/index.html'),
    )?.[1];
    expect(JSON.parse(jsonLd ?? '')).toMatchObject({ headline: HOSTILE });
  });

  it('yazı sayfasının SEO bilgilerini üretir', async () => {
    const { text } = await build(
      makeSnapshot({
        posts: [makePost('a', { excerpt: 'Özet', termIds: ['t'] })],
        terms: [makeTerm('t', { name: 'Yazılım' })],
      }),
    );
    const html = text('blog/a/index.html');
    expect(html).toContain('<html lang="tr">');
    expect(html).toContain('<link rel="canonical" href="https://ornek.com/blog/a/">');
    expect(html).toContain('<meta name="description" content="Özet">');
    expect(html).toContain('"@type":"BlogPosting"');
    expect(html).toContain('"@type":"BreadcrumbList"');
    expect(html).toContain('1 Ocak 2026');
  });

  it('CSP özeti sayfadaki satır içi script ile eşleşir', async () => {
    const { text, headers } = await build(makeSnapshot());
    const inline = text('index.html').split('<script>')[1]?.split('</script>')[0];
    expect(inline).toBe(THEME_INIT_SCRIPT);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(inline));
    expect(headers).toContain(`'sha256-${Buffer.from(digest).toString('base64')}'`);
  });

  it('yalnızca sitede olan dosyalar süresiz önbelleklenir', async () => {
    const { headers } = await build(makeSnapshot());
    expect(headers).toMatch(/\n\/_theme\/minimal\/[^/]+\/\*\n {2}Cache-Control: .*immutable\n/);
    expect(headers).not.toContain('/_theme/*');

    const diagrams = Array.from({ length: 200 }, (_, i) => `_core/diagram.${i}.svg`);
    const files = [...diagrams, '_core/loader.1.js', 'blog/a/index.html'];
    const rules = await headersFile(makeSnapshot().settings, files);
    expect(rules).toContain('\n/_core/loader.1.js\n');
    expect(rules).not.toContain('/blog/a');
    // Cloudflare'in sınırı 100 kuraldır.
    expect(rules.match(/^\//gm)?.length).toBeLessThanOrEqual(100);
  });

  it('beslemelerde göreli adresleri tamamlar ve CDATA sonunu böler', async () => {
    const { text } = await build(
      makeSnapshot({
        posts: [makePost('a', { contentMd: '[x](/y/)\n\n`]]>`\n\n<i title="]]>">z</i>' })],
      }),
    );
    expect(text('feed.xml')).toContain('href="https://ornek.com/y/"');
    expect(text('feed.xml')).toContain(']]]]><![CDATA[>');
  });

  it('arama metnini Türkçeye göre sadeleştirir', async () => {
    const { text } = await build(
      makeSnapshot({ posts: [makePost('a', { contentMd: 'IŞIKLI Şehir' })] }),
    );
    expect(JSON.parse(text('search-index.json'))).toMatchObject({
      documents: [{ url: '/blog/a/', text: 'isikli sehir' }],
    });
  });

  it('yönlendirmeleri yazar, bozuk yolu atlar', async () => {
    const { redirects } = await build(
      makeSnapshot({
        redirects: [
          { fromPath: '/a/', toPath: '/b/', code: 301 },
          { fromPath: '/x\n/*', toPath: 'https://kotu.com', code: 302 },
        ],
      }),
    );
    expect(redirects).toBe('/a/ /b/ 301\n');
  });

  it('ana akıştan ayrılan kategori ana sayfada görünmez, kendi arşivinde listelenir', async () => {
    const base = makeSnapshot();
    const { files, text } = await build({
      ...base,
      settings: { ...base.settings, hiddenHomeCategoryIds: ['wu'] },
      terms: [
        makeTerm('genel', { name: 'Genel' }),
        makeTerm('wu', { slug: 'write-up', name: 'Write-up', description: 'Çözümler' }),
        makeTerm('ortak', { taxonomy: 'tag', name: 'SIEM' }),
      ],
      posts: [
        makePost('makale', {
          publishedAt: '2026-02-01T00:00:00.000Z',
          termIds: ['genel', 'ortak'],
        }),
        makePost('cozum1', {
          publishedAt: '2026-03-01T00:00:00.000Z',
          termIds: ['wu', 'ortak'],
          meta: { series: { name: 'Tehdit Avcılığı', part: 1 } },
        }),
        makePost('cozum2', {
          publishedAt: '2026-03-02T00:00:00.000Z',
          termIds: ['wu'],
          meta: { series: { name: 'Tehdit Avcılığı', part: 2 } },
        }),
      ],
    });
    expect(text('index.html')).toContain('Yazı makale');
    expect(text('index.html')).not.toContain('Yazı cozum1');
    expect(text('index.html')).not.toContain('/category/write-up/');
    expect(text('category/write-up/index.html')).toContain('Yazı cozum1');
    expect(text('category/write-up/index.html')).toContain('Yazı cozum2');
    expect(text('category/write-up/index.html')).not.toContain('/category/genel/');
    expect(files.has('series/tehdit-avciligi/index.html')).toBe(true);
    expect(text('blog/makale/index.html')).not.toContain('Yazı cozum1');
    expect(text('search-index.json')).toContain('cozum1');
    expect(text('sitemap.xml')).toContain('/category/write-up/');
  });

  it('gruplar arasında bekler ve ilerlemeyi bildirir', async () => {
    let pauses = 0;
    let last: readonly number[] = [];
    await build(makeSnapshot({ posts: Array.from({ length: 41 }, (_, i) => makePost(`p${i}`)) }), {
      pause: async () => void (pauses += 1),
      onProgress: (...progress) => (last = progress),
    });
    // 41 yazı, ardından 64 sayfa; her 20'de bir beklenir.
    expect(pauses).toBe(2 + 3);
    expect(last).toEqual([64, 64]);
  });
});

describe('görseller', () => {
  const media = [
    {
      id: 'g1',
      baseKey: 'media/2026/12/abc',
      mime: 'image/webp' as const,
      width: 960,
      height: 540,
      fallback: null,
      variants: [
        { width: 480, height: 270 },
        { width: 960, height: 540 },
      ],
      alt: '',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  const withImage = (mediaBaseUrl: string, id: string) =>
    makeSnapshot({
      media,
      settings: { ...makeSnapshot().settings, mediaBaseUrl },
      posts: [makePost('a', { contentMd: `![Kedi](media:${id})` })],
    });

  it('görsel kimliğini adrese ve boyutlara çevirir', async () => {
    const { text } = await build(withImage('https://media.ornek.com', 'g1'));
    expect(text('blog/a/index.html')).toContain(
      '<img src="https://media.ornek.com/media/2026/12/abc-960.webp" ' +
        'srcset="https://media.ornek.com/media/2026/12/abc-480.webp 480w, ' +
        'https://media.ornek.com/media/2026/12/abc-960.webp 960w"',
    );
    expect(text('blog/a/index.html')).toContain('width="960" height="540" alt="Kedi"');
  });

  it('silinmiş görsel veya eksik ayar, yazının adıyla hata verir', async () => {
    const error = { name: 'ContentError', message: expect.stringContaining('"Yazı a"') as string };
    await expect(build(withImage('https://media.ornek.com', 'yok'))).rejects.toMatchObject(error);
    await expect(build(withImage('', 'g1'))).rejects.toMatchObject(error);
  });
});

describe('renderPostPage', () => {
  it('yalnızca istenen yazıyı, yayındaki haliyle çizer', async () => {
    const snapshot = makeSnapshot({ posts: [makePost('diger', { contentMd: '![x](media:yok)' })] });
    const { html } = await renderPostPage(snapshot, makePost('a', { title: 'Önizle' }), {
      theme,
      sanitizer: rawHtml,
      now: NOW,
    });
    expect(html).toContain('<h1>Önizle</h1>');
  });
});
