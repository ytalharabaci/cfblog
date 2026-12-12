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
import type {
  CategoryView,
  InteractionsView,
  LinkView,
  PostCardView,
  PostView,
  TermView,
} from './page-view.ts';
import { findSeries, type Series, seriesView } from './series.ts';
import { type PublishedPost, publishedPosts, type SiteSnapshot } from './snapshot.ts';

const EXCERPT_LENGTH = 180;
const MAX_RELATED = 3;
/** Ortak kategori, ortak etiketten daha güçlü bir bağdır. */
const SHARED_WEIGHT = { category: 2, tag: 1 } as const;

/** Anlık görüntünün derlemeye hazır hali. Markdown önceden işlenmiştir; buradan sonrası senkrondur. */
export class SiteModel {
  readonly snapshot: SiteSnapshot;
  readonly now: Date;
  /** Yazılar ve sayfalar. */
  readonly all: readonly PublishedPost[];
  readonly posts: readonly PublishedPost[];
  readonly terms: readonly Term[];
  readonly series: readonly Series[];
  readonly #termsById: ReadonlyMap<string, Term>;
  readonly #hiddenHomeCategoryIds: ReadonlySet<string>;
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
    this.series = findSeries(this.posts);
    const usedTermIds = new Set(this.posts.flatMap((post) => post.termIds));
    this.terms = snapshot.terms.filter((term) => usedTermIds.has(term.id));
    this.#termsById = new Map(this.terms.map((term) => [term.id, term]));
    this.#hiddenHomeCategoryIds = new Set(snapshot.settings.hiddenHomeCategoryIds);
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
    // Sıra sahibinin verdiği sıradır; kategoriler etiketlerden önce gelir.
    return this.terms
      .filter(({ id }) => post.termIds.includes(id))
      .toSorted((a, b) => a.taxonomy.localeCompare(b.taxonomy))
      .map((term) => ({ name: term.name, url: termPath(term), taxonomy: term.taxonomy }));
  }

  get categories(): readonly Term[] {
    return this.terms.filter(({ taxonomy }) => taxonomy === 'category');
  }

  categoryViews(current: Term | null): readonly CategoryView[] {
    // Ana akıştan ayrılan kategori kendi bağımsız bölümünü gösterir, blog kategori şeridini değil.
    if (current && this.#isHiddenCategory(current)) return [];
    return this.categories
      .filter((term) => !this.#isHiddenCategory(term))
      .map((term) => ({
        name: term.name,
        url: termPath(term),
        is_current: term.id === current?.id,
      }));
  }

  /** Ana akışta görünen yazılar: ayrılan kategoriler hariç, öne çıkan başta. */
  get homePosts(): readonly PublishedPost[] {
    const visible = this.posts.filter((post) => !this.#isHiddenPost(post));
    const featured = visible.filter((post) => this.#isFeatured(post));
    return featured.length === 0
      ? visible
      : [...featured, ...visible.filter((post) => !this.#isFeatured(post))];
  }

  homeCard(post: PublishedPost): PostCardView {
    return { ...this.card(post), is_featured: this.#isFeatured(post) };
  }

  #isFeatured({ id }: PublishedPost): boolean {
    return id === this.snapshot.settings.featuredPostId;
  }

  #isHiddenCategory(term: Term): boolean {
    return term.taxonomy === 'category' && this.#hiddenHomeCategoryIds.has(term.id);
  }

  #isHiddenPost(post: PublishedPost): boolean {
    return post.termIds.some((id) => this.#hiddenHomeCategoryIds.has(id));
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
      is_featured: false,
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
    const hidden = this.#isHiddenPost(post);
    const stream = this.posts.filter((other) => this.#isHiddenPost(other) === hidden);
    const index = stream.indexOf(post);
    const found = this.series.find(({ posts }) => posts.includes(post));
    const series = found ? seriesView(found, post) : null;
    return {
      ...this.card(post),
      is_page: post.type === 'page',
      content: html,
      toc,
      related: this.#related(post).map((other) => this.card(other)),
      series,
      previous: series ? series.previous : index === -1 ? null : link(stream[index + 1]),
      next: series ? series.next : index === -1 ? null : link(stream[index - 1]),
    };
  }

  /** En çok ortak kategori ve etiketi olan yazılar; eşitlikte yeni olan önce. */
  #related(post: PublishedPost): readonly PublishedPost[] {
    if (post.type !== 'post') return [];
    const hidden = this.#isHiddenPost(post);
    const score = ({ termIds }: PublishedPost) =>
      termIds
        .filter((id) => post.termIds.includes(id))
        .reduce((sum, id) => sum + SHARED_WEIGHT[this.#termsById.get(id)?.taxonomy ?? 'tag'], 0);
    return this.posts
      .filter((other) => other.id !== post.id && this.#isHiddenPost(other) === hidden)
      .map((other) => ({ other, score: score(other) }))
      .filter((candidate) => candidate.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_RELATED)
      .map(({ other }) => other);
  }
}

function link(post: PublishedPost | undefined): LinkView | null {
  return post ? { title: post.title, url: postPath(post) } : null;
}
