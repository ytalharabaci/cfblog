import { escapeHtml } from '../html.ts';
import { socialLinksHtml } from './social-links.ts';
import type { TemplateTag } from './template-tag.ts';

/** Okunan miktarı gösteren çizgi ve yukarı çık düğmesi. İkisini de island hareket ettirir. */
export const readingProgressTag: TemplateTag = {
  name: 'reading_progress',
  render({ view, t }) {
    if (!view.post) return '';
    const label = escapeHtml(t('to_top'));
    return (
      `<div class="reading" data-island="reading"><div class="reading-bar" aria-hidden="true"></div>` +
      `<a class="to-top" href="#content" aria-label="${label}" title="${label}" hidden>↑</a></div>`
    );
  },
};

/** Tanıtım yazısı veya bağlantı girilmemişse görünmez. */
export const authorBoxTag: TemplateTag = {
  name: 'author_box',
  render({ view, settings, images, t }) {
    const { authorBio, authorName, socialLinks, title } = settings;
    if (!view.post || (authorBio === '' && socialLinks.length === 0)) return '';
    const { author: image } = images;
    const photo =
      image &&
      `<img src="${escapeHtml(image.src)}" width="${image.width}" height="${image.height}" alt="" loading="lazy" decoding="async">`;
    const links = socialLinksHtml(socialLinks, 'author-links');
    return (
      `<section class="author-box" aria-label="${escapeHtml(t('about_author'))}">${photo ?? ''}<div>` +
      `<p class="author-name">${escapeHtml(authorName || title)}</p>` +
      (authorBio && `<p class="author-bio">${escapeHtml(authorBio)}</p>`) +
      links +
      `</div></section>`
    );
  },
};
