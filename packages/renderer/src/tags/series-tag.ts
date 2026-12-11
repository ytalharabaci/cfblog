import { escapeHtml } from '../html.ts';
import type { TemplateTag } from './template-tag.ts';

/** Yazı bir serinin bölümüyse serinin adı ve açılınca bölümleri. */
export const seriesTag: TemplateTag = {
  name: 'series',
  render({ view, t }) {
    const series = view.post?.series;
    if (!series) return '';
    const parts = series.parts.map(({ title, url, is_current }) => {
      const text = escapeHtml(title);
      return is_current
        ? `<li aria-current="page"><span>${text}</span></li>`
        : `<li><a href="${escapeHtml(url)}">${text}</a></li>`;
    });
    return (
      `<details class="series"><summary><span class="series-label">${escapeHtml(t('series'))}</span> ` +
      `<span class="series-name">${escapeHtml(series.name)}</span> ` +
      `<span class="series-part">${series.part} / ${series.total}</span></summary>` +
      `<ol>${parts.join('')}</ol>` +
      `<p><a href="${escapeHtml(series.url)}">${escapeHtml(t('series_all'))}</a></p></details>`
    );
  },
};
