import type { Post } from './post.ts';
import type { SiteSettings } from './settings.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export type InteractionTarget = Pick<
  Post,
  'id' | 'type' | 'slug' | 'title' | 'commentsEnabled' | 'likesEnabled'
> & { readonly publishedAt: string };

export interface OpenInteractions {
  readonly comments: boolean;
  readonly likes: boolean;
}

/**
 * Yazıda yorum ve beğeni açık mı? Derleyici ve sunucu aynı kuralı kullanır.
 * Sabit sayfalar genel ayarı devralmaz; yalnızca açıkça açılırsa yorum alır.
 */
export function openInteractions(
  settings: SiteSettings,
  post: Omit<InteractionTarget, 'id' | 'slug' | 'title'>,
  now: Date,
): OpenInteractions {
  // Bot koruması kurulmadan hiçbir şey açılmaz.
  if (settings.turnstileSiteKey === '') return { comments: false, likes: false };
  const isPost = post.type === 'post';
  const { commentsCloseAfterDays: days } = settings;
  const age = now.getTime() - Date.parse(post.publishedAt);
  const isOld = days > 0 && age > days * DAY_MS;
  return {
    comments: (post.commentsEnabled ?? (isPost && settings.commentsEnabled)) && !isOld,
    likes: post.likesEnabled ?? (isPost && settings.likesEnabled),
  };
}
