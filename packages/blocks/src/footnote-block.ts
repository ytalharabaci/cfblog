import { escapeHtml, type RenderBlock } from '@cfblog/renderer';
import type { BlockLabels } from './labels.ts';
import { footnoteRefSyntax, footnoteSyntax, type FootnoteToken } from './syntax/index.ts';
import { tokenExtension } from './token-extension.ts';

export function footnoteBlock(labels: BlockLabels): RenderBlock {
  return {
    name: 'footnote',
    extension(context) {
      const definitions = new Map<string, FootnoteToken>();
      /** Metinde ilk geçtikleri sırayla numaralanır. */
      const order: string[] = [];
      const uses = new Map<string, number>();

      context.appendAtEnd((renderTokens) => {
        const items: string[] = [];
        // Dipnotun içinde başka dipnot geçebilir; liste dönerken uzar.
        for (let i = 0; i < order.length; i += 1) {
          const tokens = definitions.get(order[i] ?? '')?.tokens ?? [];
          const content = renderTokens(tokens).trim();
          const back = backLink(i + 1, labels.back);
          items.push(`<li id="fn-${i + 1}">${withBackLink(content, back)}</li>\n`);
        }
        if (items.length === 0) return '';
        return (
          `<section class="footnotes" aria-label="${escapeHtml(labels.footnotes)}">\n` +
          `<ol>\n${items.join('')}</ol>\n</section>\n`
        );
      });

      return {
        extensions: [
          tokenExtension(footnoteSyntax, () => ''),
          tokenExtension(footnoteRefSyntax, ({ id, raw }) => {
            if (!definitions.has(id)) return escapeHtml(raw);
            context.use();
            if (!order.includes(id)) order.push(id);
            const number = order.indexOf(id) + 1;
            const use = (uses.get(id) ?? 0) + 1;
            uses.set(id, use);
            const anchor = use === 1 ? `fnref-${number}` : `fnref-${number}-${use}`;
            const label = escapeHtml(labels.footnote.replace('{n}', String(number)));
            return (
              `<sup class="footnote-ref"><a id="${anchor}" href="#fn-${number}" ` +
              `aria-label="${label}">${number}</a></sup>`
            );
          }),
        ],
        // Çizimden önce çalışır: tanım, metinde kullanıldığı yerden sonra gelebilir.
        walkTokens(token) {
          if (token.type !== 'footnote') return;
          const footnote = token as FootnoteToken;
          if (!definitions.has(footnote.id)) definitions.set(footnote.id, footnote);
        },
      };
    },
  };
}

function backLink(number: number, label: string): string {
  const text = escapeHtml(label.replace('{n}', String(number)));
  return `<a class="footnote-back" href="#fnref-${number}" aria-label="${text}">↩</a>`;
}

function withBackLink(content: string, link: string): string {
  return content.endsWith('</p>')
    ? `${content.slice(0, -'</p>'.length)} ${link}</p>`
    : `${content}\n<p>${link}</p>`;
}
