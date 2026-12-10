import type { Mount } from '../island.ts';

// Adres burada kurulur. Nitelikler yazıdaki ham HTML'den de gelebilir; yalnızca
// beklenen kalıptaki kimlikler kullanılır.
const PLAYERS: Readonly<Record<string, { id: RegExp; url: (id: string) => string }>> = {
  youtube: {
    id: /^[\w-]{11}$/,
    url: (id) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`,
  },
  vimeo: {
    id: /^\d{1,12}$/,
    url: (id) => `https://player.vimeo.com/video/${id}?autoplay=1&dnt=1`,
  },
};

export const mount: Mount = (element, labels) => {
  const player = PLAYERS[element.dataset['provider'] ?? ''];
  const id = element.dataset['video'] ?? '';
  const link = element.querySelector('a');
  if (!player?.id.test(id) || !link) return;

  link.addEventListener('click', (event) => {
    // Yeni sekmede açmak isteyene karışılmaz.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const frame = document.createElement('iframe');
    frame.src = player.url(id);
    frame.title = element.dataset['title'] || (labels['video'] ?? '');
    frame.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
    frame.allowFullscreen = true;
    element.replaceChildren(frame);
    frame.focus();
  });
};
