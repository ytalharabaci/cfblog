import { describe, expect, it } from 'vitest';
import { createMarkdownRenderer, Registry, type RenderBlock } from '../src/index.ts';
import { rawHtml } from './fixtures.ts';

const render = createMarkdownRenderer({ sanitizer: rawHtml });

describe('Markdown', () => {
  it('temel öğeleri işler', async () => {
    const source = [
      '# Başlık',
      'Paragraf **kalın** ~~silik~~',
      '- [x] iş',
      '```ts title="x.ts"\nif (a < b) {}\n```',
      '| a | b |\n| - | -: |\n| `1` | 2 |',
    ].join('\n\n');
    expect((await render(source)).html).toMatchSnapshot();
  });

  it('başlıklara benzersiz kimlik verir, h1 kullanmaz', async () => {
    const { html, toc } = await render('# Giriş\n\n## Giriş\n\n### *Alt* `kod`\n\n#### Derin');
    expect(html).not.toContain('<h1');
    expect(toc).toEqual([
      { id: 'giris', text: 'Giriş', level: 2 },
      { id: 'giris-2', text: 'Giriş', level: 2 },
      { id: 'alt-kod', text: 'Alt kod', level: 3 },
    ]);
    expect(html).toContain('<h4 id="derin">');
  });

  it('yalnızca ilk görseli öncelikli yükler', async () => {
    const { html } = await render('![a](/1.webp)\n\n![b](/2.webp "t")');
    expect(html).toContain('<img src="/1.webp" alt="a" fetchpriority="high">');
    expect(html).toContain('<img src="/2.webp" alt="b" title="t" loading="lazy" decoding="async">');
  });

  it('ardışık satırlardaki görselleri yan yana dizer', async () => {
    const { html } = await render('![a](/1.webp)\n![b](/2.webp)\n\n![c](/3.webp) ve metin');
    expect(html).toContain(
      '<p class="image-row"><img src="/1.webp" alt="a" fetchpriority="high"><img src="/2.webp" alt="b" loading="lazy" decoding="async"></p>',
    );
    expect(html).toContain(
      '<p><img src="/3.webp" alt="c" loading="lazy" decoding="async"> ve metin</p>',
    );
    expect((await render('![a](/1.webp)')).html).not.toContain('image-row');
  });

  it('yan yana görsellere küçük kopyayı seçtirir', async () => {
    const withMedia = createMarkdownRenderer({
      sanitizer: rawHtml,
      resolveMedia: () => ({
        src: '/m-960.webp',
        srcset: '/m-480.webp 480w',
        width: 960,
        height: 540,
      }),
    });
    const { html } = await withMedia('![a](media:a)\n![b](media:b)\n\n![c](media:c)');
    expect(html.match(/sizes="\(min-width: 48rem\) 22rem, 50vw"/g)).toHaveLength(2);
    expect(html).toContain('sizes="(min-width: 48rem) 44rem, 100vw"');
  });

  it('her belgede kimlik ve görsel sayacını sıfırlar', async () => {
    const source = '## A\n\n![a](/1.webp)';
    expect(await render(source)).toEqual(await render(source));
  });

  it('öznitelikleri kaçışlar', async () => {
    const { html } = await render('![" onerror="x](/a"b.webp)\n\n```"><script>\nx\n```');
    expect(html).not.toMatch(/ onerror="x/);
    expect(html).not.toContain('<script>');
  });

  it('metindeki tablo etiketini tabloya çevirmez', async () => {
    expect((await render('`<table>`')).html).toBe('<p><code>&lt;table&gt;</code></p>\n');
  });

  it('düz metin ve okuma süresi üretir', async () => {
    const { plainText, readingMinutes } = await render(
      '## Bir\n\niki [üç](/x)\n\n- dört\n- beş\n\n| altı |\n| - |\n| yedi |',
    );
    expect(plainText).toBe('Bir iki üç dört beş altı yedi');
    expect(readingMinutes).toBe(1);
    expect((await render('kelime '.repeat(401))).readingMinutes).toBe(3);
  });

  it('son çıktıyı temizleyiciden geçirir', async () => {
    const safe = createMarkdownRenderer({ sanitizer: { sanitize: () => 'temiz' } });
    expect((await safe('<script>alert(1)</script>')).html).toBe('temiz');
  });

  it('kayıtlı blokları uygular', async () => {
    const shout: RenderBlock = {
      name: 'shout',
      extension: () => ({ renderer: { strong: ({ text }) => `<b>${text}!</b>` } }),
    };
    const withBlock = createMarkdownRenderer({ sanitizer: rawHtml, blocks: new Registry([shout]) });
    expect((await withBlock('**a**')).html).toContain('<b>a!</b>');
    expect(() => new Registry([shout, shout])).toThrow();
  });
});
