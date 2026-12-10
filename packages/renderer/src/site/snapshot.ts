import type { Post, PublicComment, SiteData } from '@cfblog/core';

/** Derlemenin ihtiyaç duyduğu her şey; derleyici başka hiçbir yerden veri okumaz. */
export interface SiteSnapshot extends Readonly<SiteData> {
  readonly posts: readonly Post[];
  /** Onaylanmış yorumlar. */
  readonly comments: readonly PublicComment[];
}

export type PublishedPost = Post & { readonly publishedAt: string };

/** Yayında olan kayıtlar, yeniden eskiye. Taslak ve ileri tarihli yazılar asla derlenmez. */
export function publishedPosts(snapshot: SiteSnapshot, now: Date): readonly PublishedPost[] {
  return snapshot.posts
    .filter(
      (post): post is PublishedPost =>
        post.status === 'published' &&
        post.publishedAt !== null &&
        Date.parse(post.publishedAt) <= now.getTime(),
    )
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id));
}
