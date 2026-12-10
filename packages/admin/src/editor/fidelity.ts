import { createBlocks } from '@cfblog/blocks';
import type { BlockContext } from '@cfblog/renderer';
import { Editor } from '@tiptap/core';
import { Marked } from 'marked';
import { createExtensions } from './extensions.ts';

const blocks = createBlocks({
  language: 'tr',
  highlight: () => Promise.resolve(null),
  // Açık olsun olmasın, her eklenti bloğu editörden kayıpsız geçer.
  plugins: {
    hasBlock: () => true,
    renderBlock: (name, attributes) => JSON.stringify([name, attributes]),
  },
});

/**
 * Yazı görsel editörden geçince içeriği değişir mi? Ham HTML gibi editörün bilmediği
 * öğeler sessizce kaybolmasın diye böyle yazılar Markdown kipinde açılır.
 */
export function survivesRichEditor(markdown: string): boolean {
  const editor = new Editor({
    extensions: createExtensions((src) => src),
    content: markdown,
    contentType: 'markdown',
  });
  try {
    return html(editor.getMarkdown()) === html(markdown);
  } finally {
    editor.destroy();
  }
}

function html(markdown: string): string {
  const marked = new Marked({ gfm: true });
  const endings: Parameters<BlockContext['appendAtEnd']>[0][] = [];
  const context: BlockContext = {
    use: () => undefined,
    addFile: () => Promise.resolve(''),
    appendAtEnd: (ending) => void endings.push(ending),
  };
  for (const block of blocks.all()) marked.use(block.extension(context));

  const tokens = marked.lexer(markdown);
  const { walkTokens } = marked.defaults;
  // Renklendirme beklenmez; karşılaştırma için renksiz hali yeterlidir.
  if (walkTokens) void marked.walkTokens(tokens, walkTokens);
  const body = marked.parser(tokens);
  const end = endings.map((ending) => ending((list) => marked.parser(list))).join('');
  return (body + end).replace(/\s+/g, ' ').trim();
}
