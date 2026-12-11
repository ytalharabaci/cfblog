import type { Post, PostDraft, PostRevision, PostSummary, PostType } from '../entities/post.ts';
import type { Redirect } from '../entities/redirect.ts';
import { readSeries } from '../entities/series.ts';
import { ConflictError, ValidationError } from '../errors/domain-error.ts';
import { decodePostCursor, encodePostCursor } from '../ports/cursor.ts';
import {
  NEW_POST_VERSION,
  type Page,
  type PostQuery,
  type PostReader,
  type PostSaveEffects,
  type PostWriter,
} from '../ports/post.ts';

export interface InMemoryPostRepositoryOptions {
  readonly knownTermIds?: readonly string[];
}

export class InMemoryPostRepository implements PostReader, PostWriter {
  readonly #posts = new Map<string, Post>();
  readonly #revisions: PostRevision[] = [];
  readonly #redirects = new Map<string, Redirect>();
  readonly #options: InMemoryPostRepositoryOptions;

  constructor(options: InMemoryPostRepositoryOptions = {}) {
    this.#options = options;
  }

  get redirects(): readonly Redirect[] {
    return [...this.#redirects.values()];
  }

  async getById(id: string): Promise<Post | null> {
    const post = this.#posts.get(id);
    return post ? structuredClone(post) : null;
  }

  async getBySlug(type: PostType, slug: string): Promise<Post | null> {
    const post = [...this.#posts.values()].find((p) => p.type === type && p.slug === slug);
    return post ? structuredClone(post) : null;
  }

  async list(query: PostQuery): Promise<Page<PostSummary>> {
    const cursor = query.cursor === undefined ? null : decodePostCursor(query.cursor);
    const matches = [...this.#posts.values()]
      .filter((p) => query.type === undefined || p.type === query.type)
      .filter((p) => query.status === undefined || p.status === query.status)
      .filter((p) => cursor === null || newestFirst(p, cursor) > 0)
      .sort(newestFirst);
    const items = matches.slice(0, query.limit).map(toSummary);
    const last = items.at(-1);
    return {
      items,
      nextCursor: last && matches.length > query.limit ? encodePostCursor(last) : null,
    };
  }

  async listRevisions(postId: string, limit: number): Promise<readonly PostRevision[]> {
    return this.#revisions
      .filter((r) => r.postId === postId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  async save(
    draft: PostDraft,
    expectedVersion: number,
    effects: PostSaveEffects = {},
  ): Promise<Post> {
    const currentVersion = this.#posts.get(draft.id)?.version ?? NEW_POST_VERSION;
    if (currentVersion !== expectedVersion) throw new ConflictError('Sürüm eski.');

    const sameSlug = await this.getBySlug(draft.type, draft.slug);
    if (sameSlug && sameSlug.id !== draft.id) throw new ConflictError('Bu adres kullanılıyor.');

    const { knownTermIds } = this.#options;
    if (knownTermIds && !draft.termIds.every((id) => knownTermIds.includes(id))) {
      throw new ValidationError('Terim bulunamadı.');
    }

    const saved: Post = {
      ...structuredClone(draft),
      termIds: [...draft.termIds].sort(),
      version: expectedVersion + 1,
    };
    this.#posts.set(saved.id, saved);
    if (effects.revision) this.#revisions.push(effects.revision);
    if (effects.redirect) this.#addRedirect(effects.redirect);
    return structuredClone(saved);
  }

  #addRedirect(redirect: Redirect): void {
    for (const [from, existing] of this.#redirects) {
      if (existing.toPath === redirect.fromPath) {
        this.#redirects.set(from, { ...existing, toPath: redirect.toPath });
      }
    }
    this.#redirects.set(redirect.fromPath, redirect);
    // Yeni adres artık gerçek bir sayfa; oradan başka yere yönlendirme kalmamalı.
    this.#redirects.delete(redirect.toPath);
  }
}

interface SortKey {
  readonly updatedAt: string;
  readonly id: string;
}

function newestFirst(a: SortKey, b: SortKey): number {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
  if (a.id !== b.id) return a.id < b.id ? 1 : -1;
  return 0;
}

function toSummary(post: Post): PostSummary {
  const { contentMd: _content, meta, termIds: _terms, ...summary } = post;
  return { ...summary, series: readSeries(meta) };
}
