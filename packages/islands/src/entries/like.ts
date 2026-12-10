import { send } from '../api.ts';
import type { Mount } from '../island.ts';
import { humanToken, loadTurnstile } from '../turnstile.ts';
import { visitResponse } from '../visit.ts';

export const mount: Mount = (element, labels) => {
  const button = element.querySelector('button');
  const count = element.querySelector<HTMLElement>('.like-count');
  const check = element.querySelector<HTMLElement>('.like-check');
  const status = element.querySelector<HTMLElement>('.like-status');
  const { post = '', siteKey = '' } = element.dataset;
  if (!button || !count || !check || !status) return;
  const key = `cfblog:liked:${post}`;

  const show = (likes: number, isLiked: boolean) => {
    count.textContent = likes > 0 ? String(likes) : '';
    button.setAttribute('aria-pressed', String(isLiked));
    button.hidden = false;
  };

  button.addEventListener('pointerenter', () => void loadTurnstile().catch(() => undefined), {
    once: true,
  });
  button.addEventListener('click', () => {
    if (button.getAttribute('aria-pressed') === 'true' || button.ariaBusy === 'true') return;
    button.ariaBusy = 'true';
    status.textContent = '';
    like()
      .then((likes) => {
        show(likes, true);
        remember(key);
      })
      .catch(() => {
        status.textContent = labels['failed'] ?? '';
      })
      .finally(() => {
        button.ariaBusy = null;
      });
  });

  async function like(): Promise<number> {
    const turnstileToken = await humanToken(check as HTMLElement, siteKey);
    const response = await send('POST', '/like', { postId: post, turnstileToken });
    return ((await response.json()) as { likes: number }).likes;
  }

  void visitResponse().then((visit) => {
    if (!visit?.likesEnabled) return;
    const isLiked = wasLiked(key);
    // Yanıt bir dakikaya kadar eski olabilir; ziyaretçi en azından kendi beğenisini görmeli.
    show(Math.max(visit.likes, isLiked ? 1 : 0), isLiked);
  });
};

function wasLiked(key: string): boolean {
  try {
    return localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

function remember(key: string): void {
  try {
    localStorage.setItem(key, '1');
  } catch {
    // Depolama kapalı; sunucu mükerrer beğeniyi yine saymaz.
  }
}
