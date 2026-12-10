import {
  COMMENT_EDIT_WINDOW_MS,
  type CreateCommentInput,
  type HitResponse,
  type StoredComment,
} from '../entities/comment.ts';
import {
  type InteractionTarget,
  openInteractions,
  type OpenInteractions,
} from '../entities/interaction.ts';
import type { SiteSettings } from '../entities/settings.ts';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  ValidationError,
} from '../errors/domain-error.ts';
import type {
  CommentReader,
  CommentWriter,
  HumanVerifier,
  InteractionTargets,
  LikeStore,
  VisitorHasher,
} from '../ports/comment.ts';
import type { OwnerNotifications } from '../ports/notifier.ts';
import type { SettingsReader } from '../ports/settings.ts';
import type { Clock, IdGenerator } from '../ports/system.ts';
import { normalizeForSearch } from '../text/normalize.ts';

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 3;
const MAX_NEW_COMMENTS = 50;

export interface InteractionServiceDeps {
  /** `null`: bot koruması kurulmamış, yorum ve beğeni kapalı. */
  readonly protection: { readonly verifier: HumanVerifier; readonly hasher: VisitorHasher } | null;
  readonly targets: InteractionTargets;
  readonly settings: SettingsReader;
  readonly comments: CommentReader & CommentWriter;
  readonly likes: LikeStore;
  readonly notifications: OwnerNotifications;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

/** Ziyaretçinin yapabildikleri: okunma yanıtı, beğeni ve yorum. */
export class InteractionService {
  readonly #deps: InteractionServiceDeps;

  constructor(deps: InteractionServiceDeps) {
    this.#deps = deps;
  }

  async hit(postId: string, since: string): Promise<HitResponse> {
    const [{ open }, likes, newComments] = await Promise.all([
      this.#target(postId),
      this.#deps.likes.count(postId),
      this.#deps.comments.approvedSince(postId, since, MAX_NEW_COMMENTS),
    ]);
    return { likes, likesEnabled: open.likes, commentsEnabled: open.comments, newComments };
  }

  async like(
    postId: string,
    token: string,
    visitor: { readonly ip: string; readonly userAgent: string },
  ): Promise<number> {
    const { open } = await this.#target(postId);
    if (!open.likes) throw new ForbiddenError('Bu yazı beğeniye kapalı.');
    const { hasher } = await this.#verified(token);
    const visitorHash = await hasher.hash('like', visitor.ip, visitor.userAgent);
    return this.#deps.likes.add(postId, visitorHash, this.#now().toISOString());
  }

  async comment(
    input: CreateCommentInput,
    ip: string,
  ): Promise<{ readonly id: string; readonly editKey: string }> {
    const { target, settings, open } = await this.#target(input.postId);
    if (!open.comments) throw new ForbiddenError('Bu yazı yoruma kapalı.');
    const { hasher } = await this.#verified(input.turnstileToken);
    if (input.parentId !== null) await this.#assertCanReply(input.parentId, input.postId);

    const { authorName, content } = input;
    const now = this.#now();
    const id = this.#deps.ids.next();
    const editKey = this.#deps.ids.next();
    const isSpam = containsBlocked(settings, `${authorName} ${content}`);
    const added = await this.#deps.comments.add(
      {
        id,
        postId: input.postId,
        parentId: input.parentId,
        authorName,
        content,
        status: isSpam ? 'spam' : 'pending',
        createdAt: now.toISOString(),
        ipHash: await hasher.hash('ip', ip),
        editKeyHash: await hasher.hash('edit', editKey),
      },
      { since: new Date(now.getTime() - RATE_WINDOW_MS).toISOString(), max: RATE_MAX },
    );
    if (!added) {
      throw new RateLimitError('Kısa sürede çok yorum gönderdiniz. Biraz sonra yeniden deneyin.');
    }
    if (!isSpam) {
      const { title: postTitle } = target;
      this.#deps.notifications.send({ kind: 'comment', postTitle, authorName, content });
    }
    return { id, editKey };
  }

  async editComment(id: string, editKey: string, content: string): Promise<void> {
    const comment = await this.#ownComment(id, editKey);
    const isSpam =
      comment.status === 'spam' || containsBlocked(await this.#deps.settings.get(), content);
    // Onaylanmış bir yorum, değiştirilince yeniden onaydan geçer.
    const status = isSpam ? 'spam' : 'pending';
    const saved = await this.#deps.comments.update(comment, { status, approvedAt: null, content });
    if (!saved) throw new ConflictError('Yorum bu sırada değişti. Yeniden deneyin.');
  }

  async deleteComment(id: string, editKey: string): Promise<void> {
    const comment = await this.#ownComment(id, editKey);
    if (!(await this.#deps.comments.remove(comment))) {
      throw new ConflictError('Yanıtlanmış yorum silinemez.');
    }
  }

  async #ownComment(id: string, editKey: string): Promise<StoredComment> {
    const comment = await this.#deps.comments.getById(id);
    const hash = await this.#deps.protection?.hasher.hash('edit', editKey);
    const isOwn = comment !== null && comment.editKeyHash === hash;
    if (!isOwn || comment.status === 'trashed') throw new ForbiddenError('Bu yorum sizin değil.');
    if (this.#now().getTime() - Date.parse(comment.createdAt) > COMMENT_EDIT_WINDOW_MS) {
      throw new ForbiddenError('Yorum artık değiştirilemez.');
    }
    return comment;
  }

  async #target(postId: string): Promise<{
    readonly target: InteractionTarget;
    readonly settings: SiteSettings;
    readonly open: OpenInteractions;
  }> {
    const [target, settings] = await Promise.all([
      this.#deps.targets.find(postId),
      this.#deps.settings.get(),
    ]);
    if (!target) throw new NotFoundError('Yazı bulunamadı.');
    const open =
      this.#deps.protection === null
        ? { comments: false, likes: false }
        : openInteractions(settings, target, this.#now());
    return { target, settings, open };
  }

  async #verified(token: string) {
    const { protection } = this.#deps;
    if (!protection || !(await protection.verifier.verify(token))) {
      throw new ForbiddenError('Robot olmadığınız doğrulanamadı. Yeniden deneyin.');
    }
    return protection;
  }

  async #assertCanReply(parentId: string, postId: string): Promise<void> {
    const parent = await this.#deps.comments.getById(parentId);
    const canReply =
      parent?.postId === postId && parent.status === 'approved' && parent.parentId === null;
    if (!canReply) throw new ValidationError('Bu yoruma yanıt verilemez.');
  }

  #now(): Date {
    return this.#deps.clock.now();
  }
}

/** Büyük/küçük harf ve aksan farkı gözetilmez. */
function containsBlocked({ blockedWords }: SiteSettings, text: string): boolean {
  // Kelime başından eşleşir: "zam" yasaksa "zaman" da yakalanır, "azami" yakalanmaz.
  const normalized = ` ${normalizeForSearch(text)}`;
  return blockedWords.some((word) => {
    const blocked = normalizeForSearch(word);
    return blocked !== '' && normalized.includes(` ${blocked}`);
  });
}
