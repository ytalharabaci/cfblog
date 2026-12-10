import { ContentError, escapeHtml, type RenderBlock } from '@cfblog/renderer';
import type { Tokens } from 'marked';
import type { BlockLabels } from './labels.ts';
import { parseCodeInfo } from './syntax/index.ts';

export interface Diagram {
  readonly svg: string;
  readonly width: number;
  readonly height: number;
}

/** Diyagramı açık ve koyu renkte çizer; yazım hatasında `Error` fırlatır. */
export type DiagramRenderer = (
  source: string,
) => Promise<{ readonly light: Diagram; readonly dark: Diagram }>;

export function mermaidBlock(labels: BlockLabels, draw: DiagramRenderer): RenderBlock {
  return {
    name: 'mermaid',
    island: { name: 'zoom', labels: { zoom: labels.zoom, close: labels.close } },
    extension(context) {
      const images = new Map<object, string>();
      return {
        async walkTokens(token) {
          if (token.type !== 'code') return;
          const { text, lang } = token as Tokens.Code;
          const { language, alt } = parseCodeInfo(lang ?? '');
          if (language !== 'mermaid') return;
          // Arama dizinine diyagramın kaynağı değil, anlamı girsin.
          Object.assign(token, { plainText: alt });

          const { light, dark } = await draw(text).catch((error: unknown) => {
            const reason = error instanceof Error ? error.message : String(error);
            throw new ContentError(`Mermaid diyagramı çizilemedi. ${reason}`, { cause: error });
          });
          const label = escapeHtml(alt || labels.diagram);
          const image = async (className: string, { svg, width, height }: Diagram) => {
            const url = await context.addFile('diagram', 'svg', svg);
            return (
              `<img src="${url}" class="${className}" alt="${label}" width="${width}" ` +
              `height="${height}" loading="lazy" decoding="async">`
            );
          };
          images.set(token, (await image('only-light', light)) + (await image('only-dark', dark)));
        },
        renderer: {
          code(token: Tokens.Code) {
            const html = images.get(token);
            if (html === undefined) return false;
            context.use();
            return `<figure class="diagram" data-island="zoom">${html}</figure>\n`;
          },
        },
      };
    },
  };
}
