import type { HtmlSanitizer } from '@cfblog/renderer';
import DOMPurify from 'dompurify';

export const domPurifySanitizer: HtmlSanitizer = {
  sanitize: (html) =>
    DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      ADD_ATTR: ['fetchpriority', 'referrerpolicy'],
      FORBID_TAGS: ['style', 'form', 'button', 'select', 'textarea'],
      FORBID_ATTR: ['style'],
      // Aksi halde "Images" gibi başlıkların kimliği silinir ve içindekiler bağlantısı bozulur.
      SANITIZE_DOM: false,
    }),
};
