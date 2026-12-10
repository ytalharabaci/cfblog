import { escapeHtml, type RenderBlock } from '@cfblog/renderer';
import type { BlockLabels } from './labels.ts';
import { embedHref, embedSyntax, embedThumbnail } from './syntax/index.ts';
import { tokenExtension } from './token-extension.ts';

/** Oynatıcı ziyaretçi tıklayınca yüklenir. JavaScript yoksa bağlantı olarak kalır. */
export function embedBlock(labels: BlockLabels): RenderBlock {
  return {
    name: 'embed',
    island: { name: 'embed', labels: { video: labels.video } },
    extension: (context) => ({
      extensions: [
        tokenExtension(embedSyntax, ({ target, title }) => {
          const href = escapeHtml(embedHref(target));
          if (target.provider === 'link') {
            return `<p><a href="${href}">${escapeHtml(title) || href}</a></p>\n`;
          }
          context.use();
          const thumbnail = embedThumbnail(target);
          const image =
            thumbnail === null
              ? ''
              : `<img src="${thumbnail}" alt="" width="480" height="360" loading="lazy" ` +
                `decoding="async" referrerpolicy="no-referrer">`;
          const label = title ? `${labels.play}: ${title}` : labels.play;
          return (
            `<div class="embed" data-island="embed" data-provider="${target.provider}" ` +
            `data-video="${target.id}" data-title="${escapeHtml(title)}">` +
            `<a href="${href}">${image}<span class="embed-label">${escapeHtml(label)}</span></a>` +
            `</div>\n`
          );
        }),
      ],
    }),
  };
}
