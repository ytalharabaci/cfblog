import { escapeHtml } from '../html.ts';
import type { TemplateTag } from './template-tag.ts';

/**
 * Sayfa çizilmeden önce çalışır ki renk yanıp sönmesin. İçeriği değişirse CSP özeti de
 * değişir; özet bu sabitten hesaplanır.
 */
export const THEME_INIT_SCRIPT =
  "try{var d=document.documentElement,t=localStorage.getItem('cfblog:theme')," +
  "f=localStorage.getItem('cfblog:font');if(t==='light'||t==='dark')d.dataset.theme=t;" +
  "if(f==='small'||f==='large')d.dataset.font=f}catch(e){}";

export const themeInitTag: TemplateTag = {
  name: 'theme_init',
  render: ({ slot }) =>
    `<meta name="color-scheme" content="light dark">\n<script>${THEME_INIT_SCRIPT}</script>` +
    `\n${slot('head')}`,
};

/** Eklentilerin sayfaya ekledikleri: `{% widgets "post_end" %}` */
export const widgetsTag: TemplateTag = {
  name: 'widgets',
  render({ slot }, name) {
    const html = slot(name);
    return html && `<div class="widgets">${html}</div>`;
  },
};

export const menuTag: TemplateTag = {
  name: 'menu',
  render({ settings, view }, name) {
    const items = settings.menus[name] ?? [];
    if (items.length === 0) return '';
    const links = items.map(({ label, url }) => {
      const current = url === view.path ? ' aria-current="page"' : '';
      return `<li><a href="${escapeHtml(url)}"${current}>${escapeHtml(label)}</a></li>`;
    });
    return `<ul class="menu">${links.join('')}</ul>`;
  },
};

const MIN_TOC_ENTRIES = 3;
const MIN_TOC_SECTIONS = 2;

/** `{% toc "h2" %}` yalnızca ana bölümleri listeler. */
export const tocTag: TemplateTag = {
  name: 'toc',
  render({ view, t }, depth) {
    const sections = depth === 'h2';
    const toc = (view.post?.toc ?? []).filter(({ level }) => !sections || level === 2);
    if (toc.length < (sections ? MIN_TOC_SECTIONS : MIN_TOC_ENTRIES)) return '';
    const items = toc.map(
      ({ id, text, level }) =>
        `<li class="toc-level-${level}"><a href="#${id}">${escapeHtml(text)}</a></li>`,
    );
    return (
      `<details class="toc" open><summary>${escapeHtml(t('toc'))}</summary>` +
      `<nav aria-label="${escapeHtml(t('toc'))}"><ol>${items.join('')}</ol></nav></details>`
    );
  },
};

export const readingTimeTag: TemplateTag = {
  name: 'reading_time',
  render({ view, t }) {
    if (!view.post) return '';
    const label = t('reading_time', { minutes: view.post.reading_minutes });
    return `<span class="reading-time">${escapeHtml(label)}</span>`;
  },
};
