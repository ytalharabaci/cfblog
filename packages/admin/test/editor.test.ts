// @vitest-environment jsdom
import { Editor, type JSONContent } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import { createExtensions } from '../src/editor/extensions.ts';
import { survivesRichEditor } from '../src/editor/fidelity.ts';

const editors: Editor[] = [];

const open = (content: string | JSONContent, contentType: 'markdown' | 'json') => {
  const editor = new Editor({
    extensions: createExtensions((src) => `/dosya/${src}`),
    content,
    contentType,
  });
  editors.push(editor);
  return editor;
};

// Açık kalan editörün zamanlayıcısı, testler bitip sayfa kapandıktan sonra hata veriyordu.
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

const SAFE: Record<string, string> = {
  biçimler: '## Alt *eğik* **kalın** ~~çizik~~ `kod`\n\nSatır 1  \nSatır 2',
  'iç içe liste': '- a\n  - b\n    1. c\n    2. d\n- e\n\n  paragraf\n\n1. x\n2. y',
  'görev listesi': '- [ ] yap\n- [x] oldu\n  - [ ] iç',
  kod: '```ts title="x.ts" {2}\nconst a = `1`;\n\n  if (a < 2) {}\n```',
  'iç içe kod': '````md\n```\nx\n```\n````',
  tablo: '| a | b |\n| :--- | ---: |\n| 1 \\| 2 | **k** |\n| `x` | y |',
  görsel: '![alt metin](media:abc "Başlık")',
  alıntı: '> alıntı\n>\n> - liste\n\n---\n\nson',
  'kaçışlı metin':
    '1 * 2 * 3, a_b_c, 5 < 6 & \\*yıldız\\* [x]\n\n1\\. madde\n\n\\# başlık\n\n\\- x',
  bağlantı: 'https://ornek.com ve [b](https://a.com "t") <a@b.co>',
  kutu: ':::not\nİçerik **kalın**\n:::\n\n:::uyari Özel başlık\n- a\n- b\n\n  c\n:::',
  'iç içe bloklar':
    ':::detay Aç\n:::ipucu\n```md\n:::not\n:::\n```\n:::\n\n:::tabs\n@tab Bir\nx\n\n| a |\n| - |\n| b |\n@tab İki\n- y\n:::\n:::\n\nson',
  'alıntıda kutu': '> :::not\n> c\n> :::',
  video: '::youtube{id=dQw4w9WgXcQ title="Örnek"}\n\n::embed{url="https://vimeo.com/76979871"}',
  'eklenti bloğu': 'önce\n\n::galeri{ad="a b" n=3}\n\n- liste\n\n::bos{}',
  'bağlantı olan gömme': '::embed{url="https://ornek.com/a?b=1&c=2"}',
  dipnot: 'a[^1] b[^iki]\n\n[^iki]: İkinci\n\n    - madde\n\n[^1]: Birinci `kod`\n\nson',
  'kapanmamış blok': ':::not\nkapanmadı',
  boş: '',
};

describe('editör', () => {
  it.each(Object.entries(SAFE))('%s içeriğini kaybetmez', (_name, markdown) => {
    expect(survivesRichEditor(markdown)).toBe(true);
    // İkinci geçişte metin artık hiç değişmemeli.
    const once = open(markdown, 'markdown').getMarkdown();
    expect(open(once, 'markdown').getMarkdown()).toBe(once);
  });

  it.each([
    ['ham HTML', '<details><summary>a</summary>b</details>'],
    ['satır içi HTML', 'metin <kbd>x</kbd>'],
    ['bağlantılı görsel', '[![r](media:z)](https://a.com)'],
  ])('%s içeren yazıyı görsel editörde açmaz', (_name, markdown) => {
    expect(survivesRichEditor(markdown)).toBe(false);
  });

  it.each([
    '# x',
    '1. x',
    '2) x',
    '- x',
    '+ x',
    '---',
    '===',
    '```',
    '~~~',
    ':::not',
    ':::',
    '::youtube{id=dQw4w9WgXcQ}',
    '@tab x',
    '[^1]: x',
  ])('düz "%s" metni paragraf kalır', (text) => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'önce' }] },
        { type: 'paragraph', content: [{ type: 'text', text }] },
      ],
    };
    const markdown = open(doc, 'json').getMarkdown();
    expect(open(markdown, 'markdown').getJSON()).toEqual(doc);
  });

  it('görseli dosyasıyla gösterir, kimliğiyle kaydeder', () => {
    const editor = open('![a](media:abc)', 'markdown');
    expect(editor.getHTML()).toContain('src="/dosya/media:abc"');
    editor.commands.setContent(editor.getHTML());
    expect(editor.getMarkdown().trim()).toBe('![a](media:abc)');
  });
});
