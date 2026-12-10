import { isReservedPageSlug, postPath } from '../entities/paths.ts';
import type {
  CreatePostInput,
  Post,
  PostDraft,
  PostRevision,
  PostStatus,
  PostSummary,
  PostType,
  UpdatePostInput,
} from '../entities/post.ts';
import { ConflictError, NotFoundError, ValidationError } from '../errors/domain-error.ts';
import {
  NEW_POST_VERSION,
  type Page,
  type PostQuery,
  type PostReader,
  type PostSaveEffects,
  type PostWriter,
} from '../ports/post.ts';
import type { Clock, IdGenerator } from '../ports/system.ts';
import { findFreeSlug, slugify } from '../text/slug.ts';

const ALLOWED_TRANSITIONS: Readonly<Record<PostStatus, readonly PostStatus[]>> = {
  draft: ['scheduled', 'published', 'trashed'],
  scheduled: ['draft', 'published', 'trashed'],
  published: ['draft', 'trashed'],
  trashed: ['draft'],
};

/** Otomatik kayıt her seferinde yeni sürüm üretip D1 yazma kotasını tüketmesin. */
const REVISION_INTERVAL_MS = 10 * 60 * 1000;
const REVISION_LIST_LIMIT = 50;

export interface PostServiceDeps {
  readonly reader: PostReader;
  readonly writer: PostWriter;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

export class PostService {
  readonly #deps: PostServiceDeps;

  constructor(deps: PostServiceDeps) {
    this.#deps = deps;
  }

  async get(id: string): Promise<Post> {
    const post = await this.#deps.reader.getById(id);
    if (!post) throw new NotFoundError('Yazı bulunamadı.');
    return post;
  }

  async list(query: PostQuery): Promise<Page<PostSummary>> {
    return this.#deps.reader.list(query);
  }

  async listRevisions(id: string): Promise<readonly PostRevision[]> {
    await this.get(id);
    return this.#deps.reader.listRevisions(id, REVISION_LIST_LIMIT);
  }

  async create(input: CreatePostInput): Promise<Post> {
    if (input.slug) await this.#assertSlugUsable(input.type, input.slug);

    const draft: PostDraft = {
      id: this.#deps.ids.next(),
      type: input.type,
      slug: input.slug ?? (await this.#generateSlug(input.type, input.title)),
      title: input.title,
      excerpt: input.excerpt ?? '',
      contentMd: input.contentMd ?? '',
      coverMediaId: input.coverMediaId ?? null,
      status: input.status,
      publishedAt: this.#resolvePublishedAt(input.status, null, input.publishedAt ?? null),
      updatedAt: this.#deps.clock.now().toISOString(),
      commentsEnabled: input.commentsEnabled ?? null,
      likesEnabled: input.likesEnabled ?? null,
      meta: input.meta ?? {},
      termIds: [...new Set(input.termIds)],
    };
    return this.#deps.writer.save(draft, NEW_POST_VERSION);
  }

  async update(id: string, input: UpdatePostInput): Promise<Post> {
    const current = await this.get(id);
    // Yan etkiler `current` üzerinden hesaplandığı için sürüm baştan karşılaştırılır.
    if (current.version !== input.version) {
      throw new ConflictError('Yazı siz düzenlerken değiştirilmiş.');
    }
    const next = this.#applyPatch(current, input);
    if (next.slug !== current.slug) await this.#assertSlugUsable(next.type, next.slug);

    const effects = await this.#saveEffects(current, next);
    return this.#deps.writer.save(next, input.version, effects);
  }

  async trash(id: string, version: number): Promise<Post> {
    return this.update(id, { version, status: 'trashed' });
  }

  #applyPatch(current: Post, input: UpdatePostInput): PostDraft {
    const status = input.status ?? current.status;
    const statusChanged = status !== current.status;
    if (statusChanged && !ALLOWED_TRANSITIONS[current.status].includes(status)) {
      throw new ValidationError(
        `Yazı "${current.status}" durumundan "${status}" durumuna geçemez.`,
      );
    }
    const requestedDate = orCurrent(input.publishedAt, current.publishedAt);
    // Zamanı geçmiş ama henüz yayınlanmamış yazının metni düzenlenebilmeli.
    const scheduleChanged = statusChanged || requestedDate !== current.publishedAt;

    return {
      id: current.id,
      type: current.type,
      status,
      publishedAt: scheduleChanged
        ? this.#resolvePublishedAt(status, current.publishedAt, requestedDate)
        : current.publishedAt,
      updatedAt: this.#deps.clock.now().toISOString(),
      slug: orCurrent(input.slug, current.slug),
      title: orCurrent(input.title, current.title),
      excerpt: orCurrent(input.excerpt, current.excerpt),
      contentMd: orCurrent(input.contentMd, current.contentMd),
      coverMediaId: orCurrent(input.coverMediaId, current.coverMediaId),
      commentsEnabled: orCurrent(input.commentsEnabled, current.commentsEnabled),
      likesEnabled: orCurrent(input.likesEnabled, current.likesEnabled),
      meta: orCurrent(input.meta, current.meta),
      termIds: [...new Set(orCurrent(input.termIds, current.termIds))],
    };
  }

  async #saveEffects(current: Post, next: PostDraft): Promise<PostSaveEffects> {
    const contentChanged = next.title !== current.title || next.contentMd !== current.contentMd;
    const keepRevision = contentChanged && (await this.#isRevisionDue(current.id));
    const movedWhilePublic = current.status === 'published' && next.slug !== current.slug;

    return {
      ...(keepRevision && {
        revision: {
          id: this.#deps.ids.next(),
          postId: current.id,
          title: current.title,
          contentMd: current.contentMd,
          createdAt: this.#deps.clock.now().toISOString(),
        },
      }),
      ...(movedWhilePublic && {
        redirect: { fromPath: postPath(current), toPath: postPath(next), code: 301 },
      }),
    };
  }

  async #isRevisionDue(postId: string): Promise<boolean> {
    const [latest] = await this.#deps.reader.listRevisions(postId, 1);
    if (!latest) return true;
    return this.#deps.clock.now().getTime() - Date.parse(latest.createdAt) >= REVISION_INTERVAL_MS;
  }

  #resolvePublishedAt(
    status: PostStatus,
    currentDate: string | null,
    requestedDate: string | null,
  ): string | null {
    const now = this.#deps.clock.now();
    const isFuture = requestedDate !== null && Date.parse(requestedDate) > now.getTime();

    if (status === 'scheduled' && !isFuture) {
      throw new ValidationError('Zamanlanmış yazı için ileri bir yayın tarihi gerekir.', [
        { path: 'publishedAt', message: 'Yayın tarihi gelecekte olmalı.' },
      ]);
    }
    if (status !== 'published') return requestedDate;
    if (requestedDate === null) return now.toISOString();
    if (!isFuture) return requestedDate;
    // Zamanlanmış yazı "şimdi yayınla" ile öne çekilmiş.
    if (requestedDate === currentDate) return now.toISOString();
    throw new ValidationError('İleri tarihli yazı "zamanlanmış" olarak kaydedilmelidir.', [
      { path: 'publishedAt', message: 'Yayın tarihi gelecekte olamaz.' },
    ]);
  }

  async #assertSlugUsable(type: PostType, slug: string): Promise<void> {
    if (type === 'page' && isReservedPageSlug(slug)) {
      throw new ValidationError('Bu adres sistem tarafından kullanılıyor.', [
        { path: 'slug', message: 'Başka bir adres seçin.' },
      ]);
    }
    if (await this.#deps.reader.getBySlug(type, slug)) {
      throw new ConflictError('Bu adres başka bir yazıda kullanılıyor.');
    }
  }

  async #generateSlug(type: PostType, title: string): Promise<string> {
    const base = slugify(title) || (type === 'post' ? 'yazi' : 'sayfa');
    const slug = await findFreeSlug(base, async (candidate) => {
      if (type === 'page' && isReservedPageSlug(candidate)) return true;
      return (await this.#deps.reader.getBySlug(type, candidate)) !== null;
    });
    if (!slug) throw new ConflictError('Bu başlık için boş bir adres bulunamadı.');
    return slug;
  }
}

/** `??` kullanılmaz, çünkü `null` geçerli bir değerdir. */
function orCurrent<T>(value: T | undefined, current: T): T {
  return value === undefined ? current : value;
}
