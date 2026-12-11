import { escapeHtml } from '../html.ts';
import { SHARE_ICONS } from './share-icons.ts';
import type { TemplateTag } from './template-tag.ts';

interface ShareTarget {
  readonly icon: keyof typeof SHARE_ICONS;
  /** Boşsa adı çeviriden gelir. */
  readonly name: string;
  readonly link: (url: string, title: string) => string;
}

const query = (base: string, params: Readonly<Record<string, string>>) =>
  // URLSearchParams boşluğu "+" yapar; e-posta programları bunu olduğu gibi gösterir.
  `${base}?${Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&')}`;

const TARGETS: readonly ShareTarget[] = [
  {
    icon: 'whatsapp',
    name: 'WhatsApp',
    link: (url, title) => query('https://wa.me/', { text: `${title} ${url}` }),
  },
  {
    icon: 'x',
    name: 'X',
    link: (url, title) => query('https://x.com/intent/post', { text: title, url }),
  },
  {
    icon: 'linkedin',
    name: 'LinkedIn',
    link: (url) => query('https://www.linkedin.com/sharing/share-offsite/', { url }),
  },
  {
    icon: 'facebook',
    name: 'Facebook',
    link: (url) => query('https://www.facebook.com/sharer/sharer.php', { u: url }),
  },
  {
    icon: 'telegram',
    name: 'Telegram',
    link: (url, title) => query('https://t.me/share/url', { url, text: title }),
  },
  {
    icon: 'email',
    name: '',
    link: (url, title) => query('mailto:', { subject: title, body: url }),
  },
];

/** Düz bağlantılar: hiçbir sosyal ağın scripti siteye girmez. Kopyalamayı island ekler. */
export const shareTag: TemplateTag = {
  name: 'share',
  render({ view, settings, t }) {
    if (view.template !== 'post' || !view.post) return '';
    const url = settings.baseUrl + view.path;
    const { title } = view.post;
    const items = TARGETS.map(({ icon, name, link }) => {
      const label = escapeHtml(t('share_with', { name: name || t('share_email') }));
      const href = link(url, title);
      const target = href.startsWith('https:') ? ' target="_blank" rel="noopener nofollow"' : '';
      return (
        `<li><a class="share-${icon}" href="${escapeHtml(href)}"${target} aria-label="${label}" title="${label}">` +
        `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">` +
        `<path d="${SHARE_ICONS[icon]}"/></svg></a></li>`
      );
    });
    return (
      `<div class="share" data-island="share" data-url="${escapeHtml(url)}" data-title="${escapeHtml(title)}">` +
      `<p class="share-title">${escapeHtml(t('share'))}</p><ul>${items.join('')}</ul>` +
      `<p class="share-status" role="status"></p></div>`
    );
  },
};
