import type { DiagramRenderer } from '@cfblog/blocks';
import { parseCodeInfo } from '@cfblog/blocks/syntax';
import { CodeBlock } from '@tiptap/extension-code-block';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { NodeView, ViewMutationRecord } from '@tiptap/pm/view';
import { fenceFor } from '../markdown-escape.ts';

const TYPING_PAUSE_MS = 500;

/** `language` niteliği açılış satırının tamamını tutar: `ts title="x.ts" {2}` */
const infoOf = (node: ProseMirrorNode): string => {
  const info: unknown = node.attrs['language'];
  return typeof info === 'string' ? info : '';
};

/** Kod bloğu; `mermaid` dilinde yazının altında diyagramı da gösterir. */
export function codeBlockWith(draw: DiagramRenderer | null) {
  return CodeBlock.extend({
    addAttributes() {
      return {
        language: {
          default: null,
          parseHTML: (element) =>
            element.getAttribute('data-info') ??
            /(?:^|\s)language-(\S+)/.exec(element.firstElementChild?.className ?? '')?.[1] ??
            null,
          renderHTML: ({ language }) => (language ? { 'data-info': String(language) } : {}),
        },
      };
    },
    addNodeView() {
      return ({ node }) => new CodeBlockView(node, draw);
    },
    /** İçinde ``` geçen kod bloğu yarıda kapanmasın. */
    renderMarkdown(node) {
      const code = (node.content ?? []).map(({ text }) => text ?? '').join('');
      const fence = fenceFor(code);
      const info: unknown = node.attrs?.['language'];
      return `${fence}${typeof info === 'string' ? info : ''}\n${code}\n${fence}`;
    },
  });
}

class CodeBlockView implements NodeView {
  readonly dom = document.createElement('div');
  readonly contentDOM = document.createElement('code');
  readonly #info = document.createElement('div');
  readonly #diagram = document.createElement('div');
  readonly #draw: DiagramRenderer | null;
  #node: ProseMirrorNode;
  #drawn = '';
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(node: ProseMirrorNode, draw: DiagramRenderer | null) {
    this.#node = node;
    this.#draw = draw;
    const pre = document.createElement('pre');
    pre.append(this.contentDOM);
    this.dom.className = 'block-code';
    this.#info.className = 'block-code-info';
    this.#info.contentEditable = 'false';
    this.#diagram.className = 'block-diagram';
    this.#diagram.contentEditable = 'false';
    this.#diagram.setAttribute('aria-live', 'polite');
    this.dom.append(this.#info, pre, this.#diagram);
    this.#refresh(0);
  }

  update(node: ProseMirrorNode): boolean {
    if (node.type !== this.#node.type) return false;
    this.#node = node;
    this.#refresh(TYPING_PAUSE_MS);
    return true;
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    return mutation.type !== 'selection' && !this.contentDOM.contains(mutation.target);
  }

  destroy(): void {
    clearTimeout(this.#timer);
  }

  #refresh(delay: number): void {
    const info = infoOf(this.#node);
    this.#info.textContent = info;
    this.#info.hidden = !info;
    const source = parseCodeInfo(info).language === 'mermaid' ? this.#node.textContent.trim() : '';
    if (!this.#draw || source === this.#drawn) return;
    this.#drawn = source;
    clearTimeout(this.#timer);
    if (source) this.#timer = setTimeout(() => void this.#showDiagram(source), delay);
    else this.#diagram.replaceChildren();
  }

  async #showDiagram(source: string): Promise<void> {
    const content = await this.#drawInto(source);
    // Çizerken metin değiştiyse sıradaki çizim zaten yolda.
    if (source === this.#drawn) this.#diagram.replaceChildren(content);
  }

  async #drawInto(source: string): Promise<HTMLElement> {
    try {
      const drawing = await this.#draw?.(source);
      if (!drawing) return document.createElement('span');
      const picture = document.createElement('picture');
      const dark = document.createElement('source');
      const { theme } = document.documentElement.dataset;
      dark.media =
        theme === undefined ? '(prefers-color-scheme: dark)' : theme === 'dark' ? 'all' : 'not all';
      dark.srcset = dataUrl(drawing.dark.svg);
      const image = document.createElement('img');
      image.alt = 'Diyagram önizlemesi';
      image.src = dataUrl(drawing.light.svg);
      picture.append(dark, image);
      return picture;
    } catch (error) {
      const message = document.createElement('p');
      message.className = 'block-diagram-error';
      message.textContent = `Diyagram çizilemedi: ${error instanceof Error ? error.message : String(error)}`;
      return message;
    }
  }
}

function dataUrl(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
