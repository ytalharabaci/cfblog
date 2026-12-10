import type { HitResponse } from '@cfblog/core';

const { post, since } =
  document.querySelector<HTMLScriptElement>('script[data-post]')?.dataset ?? {};

/** Sayfa başına tek istek: okunmayı bildirir; beğeni sayısı ve yeni yorumlar yanıtta gelir. */
window.cfblogVisit = fetch('/api/hit', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ postId: post, since, referrer: referrer() }),
})
  .then((response) => (response.ok ? (response.json() as Promise<HitResponse>) : null))
  // Kota dolmuş veya bağlantı kopmuş olabilir; sayfa yine de okunur.
  .catch(() => null);

/** Yalnızca gelinen sitenin alan adı; sayfanın tam adresi gönderilmez. */
function referrer(): string {
  try {
    const { hostname } = new URL(document.referrer);
    return hostname === location.hostname ? '' : hostname;
  } catch {
    return '';
  }
}
