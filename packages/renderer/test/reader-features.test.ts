import { createBlocks } from '@cfblog/blocks';
import { BUILT_IN_THEMES, siteSettingsSchema } from '@cfblog/core';
import { loadBuiltInTheme } from '@cfblog/themes/node';
import { describe, expect, it } from 'vitest';
import { buildSite } from '../src/index.ts';
import { makePost, makeSnapshot, makeTerm, NOW, rawHtml } from './fixtures.ts';

const baseKey = 'media/2026/01/00000000-0000-4000-8000-00000000000';
const image = (id: string, width: number, height: number, fallback: 'jpg' | 'png' | null) => ({
  id,
  baseKey: `${baseKey}${String(width).length}`,
  mime: 'image/webp' as const,
  width,
  height,
  variants: [{ width, height }],
  alt: `${id} "alt"`,
  fallback,
  createdAt: NOW.toISOString(),
});
const media = [
  image('kapak', 1200, 630, 'jpg'),
  image('simge', 192, 192, 'png'),
  image('eski', 96, 54, null),
];

async function build(
  settings: object,
  overrides: Parameters<typeof makeSnapshot>[0] = {},
  theme: (typeof BUILT_IN_THEMES)[number] = 'minimal',
) {
  const site = await buildSite(
    makeSnapshot({
      media,
      settings: siteSettingsSchema.parse({
        title: 'Test',
        baseUrl: 'https://ornek.com',
        mediaBaseUrl: 'https://m.ornek.com',
        ...settings,
      }),
      posts: [makePost('a')],
      ...overrides,
    }),
    {
      theme: await loadBuiltInTheme(theme),
      blocks: createBlocks({ language: 'tr', highlight: async () => null }),
      sanitizer: rawHtml,
      now: NOW,
    },
  );
  return (path: string) => String(site.files.get(path) ?? '');
}

describe('paylaşım görseli', () => {
  it('kapağın JPEG kopyasını ölçüsü ve alt metniyle bildirir', async () => {
    const text = await build({}, { posts: [makePost('a', { coverMediaId: 'kapak' })] });
    const html = text('blog/a/index.html');
    const url = `https://m.ornek.com/${baseKey}4-1200.jpg`;
    expect(html).toContain(`<meta property="og:image" content="${url}">`);
    expect(html).toContain('<meta property="og:image:width" content="1200">');
    expect(html).toContain('<meta property="og:image:height" content="630">');
    expect(html).toContain('<meta property="og:image:alt" content="kapak &quot;alt&quot;">');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(html).toContain(`"image":"${url}"`);
  });

  it('eski kapakta WebP adresini, kapaksız sayfada site görselini kullanır', async () => {
    const text = await build(
      { shareImageId: 'kapak', iconMediaId: 'simge' },
      { posts: [makePost('a'), makePost('b', { coverMediaId: 'eski' })] },
    );
    expect(text('blog/b/index.html')).toContain('-96.webp">');
    for (const page of ['index.html', 'blog/a/index.html']) {
      expect(text(page)).toContain('property="og:image" content="https://m.ornek.com/');
      expect(text(page)).toMatch(/rel="icon" href="[^"]+-192\.png" sizes="192x192"/);
      expect(text(page)).toContain('rel="apple-touch-icon"');
    }
  });

  it('görsel seçilmemişse etiket de yoktur', async () => {
    const html = (await build({}))('index.html');
    expect(html).not.toContain('og:image');
    expect(html).not.toContain('rel="icon"');
    expect(html).toContain('<meta name="twitter:card" content="summary">');
  });
});

describe('paylaş düğmeleri', () => {
  it('başlık ve adresi kodlar, sayfada ve listede çıkmaz', async () => {
    const text = await build(
      {},
      { posts: [makePost('a', { title: 'Işık & "Gölge"' }), makePost('s', { type: 'page' })] },
    );
    const html = text('blog/a/index.html');
    const url = encodeURIComponent('https://ornek.com/blog/a/');
    const title = encodeURIComponent('Işık & "Gölge"');
    expect(html).toContain(`href="https://wa.me/?text=${title}%20${url}"`);
    expect(html).toContain(`https://x.com/intent/post?text=${title}&amp;url=${url}`);
    expect(html).toContain(`https://www.linkedin.com/sharing/share-offsite/?url=${url}`);
    expect(html).toContain(`https://www.facebook.com/sharer/sharer.php?u=${url}`);
    expect(html).toContain(`https://t.me/share/url?url=${url}&amp;text=${title}`);
    expect(html).toContain(`mailto:?subject=${title}&amp;body=${url}`);
    expect(html.match(/rel="noopener nofollow"/g)).toHaveLength(5);
    expect(html).toContain('aria-label="E-posta ile paylaş"');
    for (const page of ['index.html', 's/index.html']) {
      expect(text(page)).not.toContain('class="share"');
    }
  });

  it.each(BUILT_IN_THEMES)('%s temasında yazı araçları bir kez çıkar', async (theme) => {
    const html = (await build({ authorBio: 'Merhaba' }, {}, theme))('blog/a/index.html');
    for (const name of ['data-island="share"', 'data-island="reading"', 'class="author-box"']) {
      expect(
        html.split(`<`).filter((tag) => tag.includes(name)),
        name,
      ).toHaveLength(1);
    }
  });
});

describe('yazar kutusu', () => {
  it('boşken görünmez, metni kaçışlar, profilleri arama motorlarına bildirir', async () => {
    const empty = (await build({}))('blog/a/index.html');
    expect(empty).not.toContain('author-box');
    expect(empty).not.toContain('class="social"');
    const html = (
      await build({
        authorName: 'Ayşe',
        authorBio: '<b>Yazar</b>',
        socialLinks: [
          { label: 'GitHub', url: 'https://github.com/ornek' },
          { label: 'Hakkında', url: '/hakkinda/' },
        ],
      })
    )('blog/a/index.html');
    expect(html).toContain('&lt;b&gt;Yazar&lt;/b&gt;');
    expect(html).toMatch(
      /<a class="social-github" href="https:\/\/github.com\/ornek" rel="me" aria-label="GitHub"[^>]*><svg/,
    );
    expect(html).toContain('<a href="/hakkinda/" rel="me">Hakkında</a>');
    expect(html).toContain('<nav class="social" aria-label="Sosyal hesaplar">');
    expect(html).toContain('"sameAs":["https://github.com/ornek"]');
  });
});

describe('yazılar arası bağlantılar', () => {
  const day = (n: number) => `2026-01-0${n}T00:00:00.000Z`;
  const posts = [
    makePost('eski', { publishedAt: day(1), termIds: ['k'] }),
    makePost('etiketli', { publishedAt: day(2), termIds: ['e'] }),
    makePost('alakasiz', { publishedAt: day(3) }),
    makePost('yeni', { publishedAt: day(4), termIds: ['k', 'e'] }),
  ];
  const terms = [makeTerm('k'), makeTerm('e', { taxonomy: 'tag' })];

  it('ilgili yazılar ortak kategoriye, sonra etikete göre sıralanır', async () => {
    const html = (await build({}, { posts, terms }))('blog/yeni/index.html');
    const related = [...html.matchAll(/<h3><a href="([^"]+)"/g)].map(([, url]) => url);
    expect(related).toEqual(['/blog/eski/', '/blog/etiketli/']);
    expect(html).toContain('rel="prev" href="/blog/alakasiz/"');
    expect(html).not.toContain('rel="next"');
  });

  it('öne çıkan yazı yalnızca ana sayfada başa geçer', async () => {
    const text = await build({ featuredPostId: 'eski' }, { posts, terms });
    const order = (page: string, pattern: RegExp) =>
      [...text(page).matchAll(pattern)].map(([, url]) => url);
    expect(order('index.html', /<h2><a href="([^"]+)"/g)[0]).toBe('/blog/eski/');
    expect(text('index.html').match(/is-featured/g)).toHaveLength(1);
    expect(order('category/k/index.html', /<h2><a href="([^"]+)"/g)[0]).toBe('/blog/yeni/');
    expect(text('category/k/index.html')).not.toContain('is-featured');
    expect(order('feed.xml', /<link>https:\/\/ornek\.com(\/blog[^<]+)/g)[0]).toBe('/blog/yeni/');
  });
});

describe('vitrin teması', () => {
  it('kategorileri verilen sırada düğme yapar, yalnız ana bölümleri menüye koyar', async () => {
    const text = await build(
      {},
      {
        terms: [makeTerm('z', { name: 'Zeytin' }), makeTerm('a', { name: 'Armut' })],
        posts: [makePost('a', { termIds: ['a', 'z'], contentMd: '## Bir\n\n### Alt\n\n## İki' })],
      },
      'vitrin',
    );
    const filter = (page: string) =>
      /<nav class="category-filter"[\s\S]*?<\/nav>/.exec(text(page))?.[0];
    expect(filter('index.html')).toMatch(/aria-current="true">Tümü[\s\S]*Zeytin[\s\S]*Armut/);
    expect(filter('category/a/index.html')).toContain('aria-current="true">Armut');
    const toc = /<details class="toc"[\s\S]*?<\/details>/.exec(text('blog/a/index.html'))?.[0];
    expect(toc).toContain('Bölüm Menüsü');
    expect(toc?.match(/<li/g)).toHaveLength(2);
    expect(text('blog/a/index.html')).toMatch(/rel="preload" href="[^"]+inter\.woff2"/);
    expect(text('blog/a/index.html')).not.toContain('class="terms"');
  });

  it('yazı üstü kategori ve etiketleri yalnızca ayar açıldığında gösterir', async () => {
    const text = await build(
      { packageSettings: { vitrin: { post_terms: true } } },
      {
        terms: [makeTerm('a', { name: 'Armut' })],
        posts: [makePost('a', { termIds: ['a'] })],
      },
      'vitrin',
    );
    expect(text('blog/a/index.html')).toContain('<ul class="terms"');
    expect(text('blog/a/index.html')).toContain('Armut');
  });
});

describe('yazı serisi', () => {
  const part = (id: string, number: number, overrides = {}) =>
    makePost(id, { meta: { series: { name: 'Ağ Dersleri', part: number } }, ...overrides });
  const posts = [
    part('iki', 2, { title: 'İki & <b>' }),
    part('bir', 1),
    part('uc', 3, { publishedAt: '2020-01-01T00:00:00.000Z' }),
    part('taslak', 4, { status: 'draft' }),
    makePost('tek', { meta: { series: { name: 'Yalnız', part: 1 } } }),
    makePost('bozuk', { meta: { series: 'x' } }),
  ];

  it.each(BUILT_IN_THEMES)('%s temasında bölümleri sırayla gösterir', async (theme) => {
    const text = await build({}, { posts }, theme);
    const html = text('blog/iki/index.html');
    const box = /<details class="series">.*?<\/details>/s.exec(html)?.[0] ?? '';
    expect(box).toContain('Ağ Dersleri');
    expect(box).toContain('2 / 3');
    expect(box).toMatch(
      /blog\/bir\/.*<li aria-current="page"><span>İki &amp; &lt;b&gt;<\/span><\/li>.*blog\/uc\//s,
    );
    expect(box).not.toContain('taslak');
    expect(html).toMatch(/rel="prev" href="\/blog\/bir\/"><span>← Önceki bölüm/);
    expect(html).toMatch(/rel="next" href="\/blog\/uc\/"><span>Sonraki bölüm/);
    expect(text('blog/uc/index.html')).not.toContain('rel="next"');
  });

  it('serinin sayfası bölümleri baştan sona dizer', async () => {
    const text = await build({ postsPerPage: 10 }, { posts });
    const html = text('series/ag-dersleri/index.html');
    const order = [...html.matchAll(/<h2><a href="\/blog\/([^/]+)/g)].map(([, slug]) => slug);
    expect(order).toEqual(['bir', 'iki', 'uc']);
    expect(html).toContain('Yazı serisi');
    expect(text('sitemap.xml')).toContain('https://ornek.com/series/ag-dersleri/');
  });

  it('yayında tek bölümü olan seri görünmez', async () => {
    const text = await build({}, { posts });
    expect(text('blog/tek/index.html')).not.toContain('class="series"');
    expect(text('blog/bozuk/index.html')).not.toContain('class="series"');
    expect(text('series/yalniz/index.html')).toBe('');
  });
});
