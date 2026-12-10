import { createMarkdownRenderer } from '@cfblog/renderer';
import { describe, expect, it } from 'vitest';
import { createBlocks, type DiagramRenderer } from '../src/index.ts';
import { createShikiHighlighter } from '../src/code/shiki-highlighter.ts';
import { parseCodeInfo, parseEmbedUrl, writeCodeInfo } from '../src/syntax/index.ts';

const drawDiagram: DiagramRenderer = async (source) => {
  if (source.includes('bozuk')) throw new Error('Parse error on line 1');
  return {
    light: { svg: '<svg>açık</svg>', width: 100, height: 50 },
    dark: { svg: '<svg>koyu</svg>', width: 100, height: 50 },
  };
};

const render = createMarkdownRenderer({
  sanitizer: { sanitize: (html) => html },
  blocks: createBlocks({ language: 'tr', highlight: createShikiHighlighter(), drawDiagram }),
});
const html = async (markdown: string) => (await render(markdown)).html;

const BLOCKS: Readonly<Record<string, string>> = {
  'renkli kod': '```ts title="x.ts" {2}\nconst a = "b";\nreturn a; // son\n```',
  'değişiklik gösteren kod': '```ts diff\n-const a = 1;\n+const a = 2;\n const b = 3;\n```',
  'dili bilinmeyen kod': '```uydurma\n<a> & b\n```',
  diyagram: '```mermaid alt="Akış"\nflowchart LR\n```',
  kutu: ':::not\nİçerik **kalın**\n:::\n\n:::uyari Özel başlık\n- a\n- b\n:::',
  'iç içe bloklar':
    ':::detay Aç\n:::ipucu\n```md\n:::not\n:::\n```\n:::\n\n:::tabs\n@tab Bir\nx\n@tab İki\ny\n:::\n:::',
  sekmeler: ':::tabs\n@tab Bir\n\nilk\n\n@tab İki\n\n```\n@tab kod\n```\n:::',
  video: '::youtube{id=dQw4w9WgXcQ title="Örnek"}\n\n::embed{url="https://vimeo.com/76979871"}',
  'izinsiz gömme': '::embed{url="https://ornek.com/a?b=1&c=2"}',
  dipnot: 'a[^1] b[^iki] a[^1] [^yok]\n\n[^iki]: İkinci\n    devamı\n[^1]: Birinci `kod`\n\nson',
};

describe('bloklar', () => {
  it.each(Object.entries(BLOCKS))('%s', async (_name, markdown) => {
    expect(await html(markdown)).toMatchSnapshot();
  });

  it('liste ve alıntı içinde de çalışır', async () => {
    expect(await html('- a\n\n  :::not\n  **b**\n  :::\n\n> :::not\n> c\n> :::')).toMatchSnapshot();
  });

  it('paragrafın hemen altında başlayabilir', async () => {
    expect(await html('metin\n:::not\nb\n:::\nson')).toContain('<p>metin</p>\n<div class="callout');
  });

  it.each([':::not\nkapanmadı', ':::bilinmeyen\na\n:::', ':::tabs\nsahipsiz metin\n@tab a\n:::'])(
    'geçersiz blok metin olarak kalır: %j',
    async (markdown) => {
      const result = await html(markdown);
      expect(result).not.toContain('<div');
      for (const word of markdown.split(/\s+/).filter(Boolean)) expect(result).toContain(word);
    },
  );

  it('yalnızca kullanılan island ve stil istenir', async () => {
    expect(await render('düz *metin*')).toMatchObject({ usesBlocks: false, islands: [] });
    expect((await render(':::not\na\n:::')).usesBlocks).toBe(true);
    const { islands } = await render('```js\na\n```\n\n:::tabs\n@tab a\nb\n:::');
    expect(islands.map(({ name }) => name).sort()).toEqual(['code', 'tabs']);
  });

  it('arama metnine içerik girer, diyagramın kaynağı girmez', async () => {
    const { plainText } = await render(
      ':::not Başlık\nkutu\n:::\n\n```mermaid alt="Akış"\nflowchart\n```\n\na[^1]\n\n[^1]: dip',
    );
    expect(plainText).toBe('Başlık kutu Akış a dip');
  });

  it('bozuk diyagram yayını durduran hata verir', async () => {
    await expect(html('```mermaid\nbozuk\n```')).rejects.toMatchObject({
      name: 'ContentError',
      message: expect.stringContaining('Parse error on line 1') as string,
    });
  });
});

describe('güvenlik', () => {
  const HOSTILE = `"><img src=x onerror=alert(1)><script>'`;

  it.each([
    `:::not ${HOSTILE}\na\n:::`,
    `:::detay ${HOSTILE}\na\n:::`,
    `:::tabs\n@tab ${HOSTILE}\na\n:::`,
    `\`\`\`ts title="${HOSTILE}"\na\n\`\`\``,
    `\`\`\`${HOSTILE}\n${HOSTILE}\n\`\`\``,
    `\`\`\`ts diff {1}\n+${HOSTILE}\n\`\`\``,
    `\`\`\`mermaid alt="<script>"\na\n\`\`\``,
    `::youtube{id=dQw4w9WgXcQ title="<script>"}`,
    `::embed{url="https://a.com/'<script>" title="<script>"}`,
  ])('bloğa konan HTML etkisizdir: %j', async (markdown) => {
    expect(await html(markdown)).not.toMatch(/<script|<img src=x/);
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', 'ftp://a.com', 'youtube'])(
    'gömülemeyen adres: %s',
    (url) => {
      expect(parseEmbedUrl(url)).toBeNull();
    },
  );

  it('yalnızca gerçek sağlayıcıyı gömer', () => {
    expect(parseEmbedUrl('https://youtu.be/dQw4w9WgXcQ?t=3')).toEqual({
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
    });
    for (const url of [
      'https://youtube.com.kotu.com/watch?v=dQw4w9WgXcQ',
      'https://kotu.com/youtube.com',
      'https://vimeo.com/1/../x',
    ]) {
      expect(parseEmbedUrl(url)?.provider, url).toBe('link');
    }
  });
});

describe('kod bilgisi', () => {
  it.each([
    '',
    'ts',
    'c++ title="a b.cpp"',
    'text {1}',
    'ts title="x.ts" diff {2,4-6}',
    'mermaid alt="Akış şeması"',
  ])('okunup yazılınca değişmez: %j', (info) => {
    expect(writeCodeInfo(parseCodeInfo(info))).toBe(info);
  });

  it('başlıktaki kelimeyi seçenek sanmaz', () => {
    expect(parseCodeInfo('ts title="bir diff {1} dosyası"')).toMatchObject({
      diff: false,
      highlighted: '',
    });
  });
});
