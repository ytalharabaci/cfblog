import {
  openInteractions,
  postPath,
  type PublicComment,
  type Term,
  termPath,
  threadComments,
} from '@cfblog/core';
import { truncate } from '../html.ts';
import { createImageFinder, type ImageFinder } from './media-resolver.ts';
import type { RenderedMarkdown } from '../markdown/types.ts';
import type { InteractionsView, PostCardView, PostView, TermView } from './page-view.ts';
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
  readonly #findImage: ImageFinder;
  readonly #comments: ReadonlyMap<string, readonly PublicComment[]>;

  constructor(
    snapshot: SiteSnapshot,
    now: Date,
    /** Yayındaki her yazının işlenmiş hali; anahtar yazının kimliğidir. */
    rendered: ReadonlyMap<string, RenderedMarkdown>,
  ) {
    this.snapshot = snapshot;
    this.now = now;
    this.#rendered = rendered;
    this.#findImage = createImageFinder(snapshot);
    this.#comments = Map.groupBy(snapshot.comments, ({ postId }) => postId);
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
      cover: this.#findImage(post.coverMediaId),
      author: this.snapshot.settings.authorName,
      published_at: post.publishedAt,
      updated_at: post.updatedAt,
      reading_minutes: this.rendered(post).readingMinutes,
      terms: this.termViews(post),
    };
  }

  interactions(post: PublishedPost): InteractionsView {
    const threads = threadComments(this.#comments.get(post.id) ?? []);
    return {
      ...openInteractions(this.snapshot.settings, post, this.now),
      post_id: post.id,
      threads,
      // Bundan sonra onaylananlar sayfaya okunma isteğinin yanıtıyla gelir.
      newest: threads
        .flatMap(({ comment, replies }) => [comment, ...replies])
        .reduce((newest, { approvedAt }) => (approvedAt > newest ? approvedAt : newest), ''),
    };
  }

  postView(post: PublishedPost): PostView {
    const { html, toc } = this.rendered(post);
    return { ...this.card(post), is_page: post.type === 'page', content: html, toc };
  }
}
