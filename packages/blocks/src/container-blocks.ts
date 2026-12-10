import { escapeHtml, type RenderBlock } from '@cfblog/renderer';
import type { BlockLabels } from './labels.ts';
import { calloutSyntax, detailsSyntax, tabsSyntax, type TabToken } from './syntax/index.ts';
import { tokenExtension } from './token-extension.ts';

export function calloutBlock(labels: BlockLabels): RenderBlock {
  return {
    name: 'callout',
    extension: (context) => ({
      extensions: [
        tokenExtension(calloutSyntax, ({ kind, title, tokens }, parser) => {
          context.use();
          return (
            `<div class="callout callout-${kind}" role="note">` +
            `<p class="callout-title">${escapeHtml(title || labels[kind])}</p>\n` +
            `${parser.parse(tokens)}</div>\n`
          );
        }),
      ],
    }),
  };
}

export function detailsBlock(labels: BlockLabels): RenderBlock {
  return {
    name: 'details',
    extension: (context) => ({
      extensions: [
        tokenExtension(detailsSyntax, ({ title, tokens }, parser) => {
          context.use();
          return (
            `<details class="details"><summary>${escapeHtml(title || labels.details)}</summary>\n` +
            `${parser.parse(tokens)}</details>\n`
          );
        }),
      ],
    }),
  };
}

/** JavaScript yoksa sekmeler başlıklarıyla alt alta görünür. */
export const tabsBlock: RenderBlock = {
  name: 'tabs',
  island: { name: 'tabs', labels: {} },
  extension: (context) => ({
    extensions: [
      tokenExtension(tabsSyntax, ({ tokens }, parser) => {
        context.use();
        return `<div class="tabs" data-island="tabs">\n${parser.parse(tokens)}</div>\n`;
      }),
      {
        name: 'tab',
        renderer(token) {
          const { title, tokens } = token as unknown as TabToken;
          return (
            `<section class="tab"><p class="tab-title">${escapeHtml(title)}</p>\n` +
            `${this.parser.parse(tokens)}</section>\n`
          );
        },
      },
    ],
  }),
};
