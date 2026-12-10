import type { DiagramRenderer } from '@cfblog/blocks';
import { type Extensions, mergeAttributes } from '@tiptap/core';
import { Image } from '@tiptap/extension-image';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Paragraph } from '@tiptap/extension-paragraph';
import { TableKit } from '@tiptap/extension-table';
import { Markdown } from '@tiptap/markdown';
import { StarterKit } from '@tiptap/starter-kit';
import { Marked, type marked } from 'marked';
import { blockNodes } from './blocks/block-nodes.ts';
import { codeBlockWith } from './blocks/code-block.ts';
import { escapeBlockStarts } from './markdown-escape.ts';

/** "1. madde" veya "# başlık" diye yazılmış düz paragraf, kaydedilince listeye dönüşmesin. */
const SafeParagraph = Paragraph.extend({
  renderMarkdown: (node, helpers, context) =>
    escapeBlockStarts(Paragraph.config.renderMarkdown?.call(noThis, node, helpers, context) ?? ''),
});
// Tiptap bu işlevleri `this` kullanmadan tanımlıyor; tipleri yine de bir değer istiyor.
const noThis = {
  name: 'paragraph',
  options: { HTMLAttributes: {} },
  storage: {},
  parent: undefined,
};

export type ResolveImage = (src: string) => string;

/** Yazıda `media:<kimlik>` durur; editörde gerçek dosya gösterilir. */
function imageWith(resolve: ResolveImage) {
  return Image.extend({
    renderHTML({ HTMLAttributes }) {
      const src = String(HTMLAttributes['src'] ?? '');
      return [
        'img',
        mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
          src: resolve(src),
          'data-src': src,
        }),
      ];
    },
    addAttributes() {
      return {
        ...this.parent?.(),
        src: {
          default: null,
          // Editör içinde kopyalanıp yapıştırılan görsel kimliğini korusun.
          parseHTML: (element) => element.getAttribute('data-src') ?? element.getAttribute('src'),
        },
      };
    },
  });
}

export function createExtensions(
  resolveImage: ResolveImage,
  drawDiagram: DiagramRenderer | null = null,
): Extensions {
  return [
    StarterKit.configure({
      paragraph: false,
      codeBlock: false,
      // Markdown'da karşılığı olmayan biçim kaydedilince kaybolurdu.
      underline: false,
      link: { openOnClick: false, defaultProtocol: 'https' },
    }),
    SafeParagraph,
    codeBlockWith(drawDiagram),
    ...blockNodes,
    imageWith(resolveImage),
    TableKit.configure({ table: { resizable: false } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Markdown.configure({
      // Ortak `marked` kullanılsaydı her editör ona blokları yeniden eklerdi.
      marked: new Marked() as unknown as typeof marked,
      markedOptions: { gfm: true },
    }),
  ];
}
