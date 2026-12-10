import { postPath, type Term, termPath } from '@cfblog/core';
import { truncate } from '../html.ts';
import type { RenderedMarkdown } from '../markdown/types.ts';
import type { PostCardView, PostView, TermView } from './page-view.ts';
import { type PublishedPost, publishedPosts, type SiteSnapshot } from './snapshot.ts';

const EXCERPT_LENGTH = 180;

/** Anlık görüntünün derlemeye hazır hali. Markdown önceden işlenmiştir; buradan sonrası senkrondur. */
export class SiteModel {
  readonly snapshot: SiteSnapshot;
  readonly now: Date;
  /** Yazılar ve sayfalar. */
  readonly all: readonly PublishedPost[];
  readonly posts: readonly PublishedPost[];
  readonly terms: readonly Term[];
  readonly #termsById: ReadonlyMap<string, Term>;
  readonly #rendered: ReadonlyMap<string, RenderedMarkdown>;

  constructor(
    snapshot: SiteSnapshot,
    now: Date,
    /** Yayındaki her yazının işlenmiş hali; anahtar yazının kimliğidir. */
    rendered: ReadonlyMap<string, RenderedMarkdown>,
  ) {
    this.snapshot = snapshot;
    this.now = now;
    this.#rendered = rendered;
    this.all = publishedPosts(snapshot, now);
    this.posts = this.all.filter((post) => post.type === 'post');
    const usedTermIds = new Set(this.posts.flatMap((post) => post.termIds));
    this.terms = snapshot.terms.filter((term) => usedTermIds.has(term.id));
    this.#termsById = new Map(this.terms.map((term) => [term.id, term]));
  }

  postsIn(term: Term): readonly PublishedPost[] {
    return this.posts.filter((post) => post.termIds.includes(term.id));
  }

  rendered(post: PublishedPost): RenderedMarkdown {
    const result = this.#rendered.get(post.id);
    if (!result) throw new Error(`"${post.title}" işlenmemiş.`);
    return result;
  }

  excerpt(post: PublishedPost): string {
    return post.excerpt || truncate(this.rendered(post).plainText, EXCERPT_LENGTH);
  }

  termViews(post: PublishedPost): readonly TermView[] {
    return post.termIds
      .map((id) => this.#termsById.get(id))
      .filter((term) => term !== undefined)
      .sort((a, b) => a.taxonomy.localeCompare(b.taxonomy) || a.name.localeCompare(b.name))
      .map((term) => ({ name: term.name, url: termPath(term), taxonomy: term.taxonomy }));
  }

  card(post: PublishedPost): PostCardView {
    return {
      title: post.title,
      url: postPath(post),
      excerpt: this.excerpt(post),
      author: this.snapshot.settings.authorName,
      published_at: post.publishedAt,
      updated_at: post.updatedAt,
      reading_minutes: this.rendered(post).readingMinutes,
      terms: this.termViews(post),
    };
  }

  postView(post: PublishedPost): PostView {
    const { html, toc } = this.rendered(post);
    return { ...this.card(post), is_page: post.type === 'page', content: html, toc };
  }
}
