import { escapeHtml } from '../html.ts';
import type { Island } from '../markdown/types.ts';
import type { Translate } from '../theme/theme-package.ts';
import type { TemplateTag } from './template-tag.ts';

/** Sayfanın kullandığı blok stili ve scriptler. Blok kullanmayan sayfaya hiçbir şey eklemez. */
export const islandsTag: TemplateTag = {
  name: 'islands',
  render({ view, core, t }) {
    if (!core) return '';
    const lines: string[] = [];
    if (view.block_styles) lines.push(`<link rel="stylesheet" href="${core.blockStyles}">`);

    if (view.visit) {
      const { post_id: postId, since } = view.visit;
      lines.push(
        `<script type="module" src="${core.visit}" data-post="${escapeHtml(postId)}" data-since="${since}"></script>`,
      );
    }

    const links = [...(view.islands ?? []), searchIsland(t)].flatMap(({ name, labels }) => {
      const url = core.islands[name];
      if (url === undefined) return [];
      const json = escapeHtml(JSON.stringify(labels));
      // Arama her sayfadadır ama çoğu ziyarette kullanılmaz; kutuya odaklanınca indirilir.
      const lazy = name === 'search' && view.template !== 'search';
      const rel = lazy ? 'cfblog-island' : 'modulepreload';
      return `<link rel="${rel}" href="${url}" data-island="${name}" data-labels="${json}">`;
    });
    if (links.length > 0) {
      lines.push(...links, `<script type="module" src="${core.loader}"></script>`);
    }
    return lines.join('\n');
  },
};

function searchIsland(t: Translate): Island {
  return {
    name: 'search',
    labels: {
      found: t('search_found'),
      none: t('search_none'),
      failed: t('search_failed'),
    },
  };
}

const RESULTS = `<p class="search-status" role="status"></p><ol class="search-results"></ol>`;

/**
 * Arama formu. `{% search_box "header" %}` üst menüdeki, sonuçları altında açılan kutudur.
 * Arama sayfasında ise form sonuç alanıyla birlikte basılır; script'siz gönderim oraya düşer.
 */
export const searchBoxTag: TemplateTag = {
  name: 'search_box',
  render({ view, t }, place) {
    if (place === 'header') {
      if (view.template === 'search') return '';
      return (
        `<div class="site-search" data-island="search"><form role="search" action="/search/">` +
        `<input name="q" type="search" autocomplete="off" required` +
        ` aria-label="${escapeHtml(t('search_label'))}" placeholder="${escapeHtml(t('search'))}">` +
        `</form><div class="site-search-panel" hidden>${RESULTS}</div></div>`
      );
    }
    const form =
      `<form class="search-box" role="search" action="/search/">` +
      `<label for="search-q">${escapeHtml(t('search_label'))}</label>` +
      `<input id="search-q" name="q" type="search" autocomplete="off" required>` +
      `<button type="submit">${escapeHtml(t('search'))}</button></form>`;
    if (view.template !== 'search') return form;
    return (
      `<div data-island="search">${form}` +
      `${RESULTS}<noscript><p>${escapeHtml(t('search_noscript'))}</p></noscript></div>`
    );
  },
};
