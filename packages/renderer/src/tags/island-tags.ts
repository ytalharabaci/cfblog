import { escapeHtml } from '../html.ts';
import type { TemplateTag } from './template-tag.ts';

/** Sayfanın kullandığı blok stili ve scriptler. Blok kullanmayan sayfaya hiçbir şey eklemez. */
export const islandsTag: TemplateTag = {
  name: 'islands',
  render({ view, core }) {
    if (!core) return '';
    const lines: string[] = [];
    if (view.block_styles) lines.push(`<link rel="stylesheet" href="${core.blockStyles}">`);

    if (view.visit) {
      const { post_id: postId, since } = view.visit;
      lines.push(
        `<script type="module" src="${core.visit}" data-post="${escapeHtml(postId)}" data-since="${since}"></script>`,
      );
    }

    const links = (view.islands ?? []).flatMap(({ name, labels }) => {
      const url = core.islands[name];
      if (url === undefined) return [];
      const json = escapeHtml(JSON.stringify(labels));
      return `<link rel="modulepreload" href="${url}" data-island="${name}" data-labels="${json}">`;
    });
    if (links.length > 0) {
      lines.push(...links, `<script type="module" src="${core.loader}"></script>`);
    }
    return lines.join('\n');
  },
};

/** Arama formu. Arama sayfasında sonuçların yazılacağı alanı da içerir. */
export const searchBoxTag: TemplateTag = {
  name: 'search_box',
  render({ view, t }) {
    const form =
      `<form class="search-box" role="search" action="/search/">` +
      `<label for="search-q">${escapeHtml(t('search_label'))}</label>` +
      `<input id="search-q" name="q" type="search" autocomplete="off" required>` +
      `<button type="submit">${escapeHtml(t('search'))}</button></form>`;
    if (view.template !== 'search') return form;
    return (
      `<div data-island="search">${form}` +
      `<p class="search-status" role="status"></p><ol class="search-results"></ol>` +
      `<noscript><p>${escapeHtml(t('search_noscript'))}</p></noscript></div>`
    );
  },
};
