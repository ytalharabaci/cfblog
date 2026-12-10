import type { CommentStatus, StoredComment } from '../entities/comment.ts';
import { ConflictError, NotFoundError } from '../errors/domain-error.ts';
import type {
  CommentLister,
  CommentQuery,
  CommentReader,
  CommentWriter,
} from '../ports/comment.ts';
import type { Clock } from '../ports/system.ts';

export interface ModerationServiceDeps {
  readonly comments: CommentLister & CommentReader & CommentWriter;
  readonly clock: Clock;
}

/** Blog sahibinin yorumlar üzerindeki işlemleri. */
export class ModerationService {
  readonly #deps: ModerationServiceDeps;

  constructor(deps: ModerationServiceDeps) {
    this.#deps = deps;
  }

  list(query: CommentQuery) {
    return this.#deps.comments.list(query);
  }

  async setStatus(id: string, status: CommentStatus): Promise<void> {
    const comment = await this.#get(id);
    if (comment.status === status) return;
    const approvedAt = status === 'approved' ? this.#deps.clock.now().toISOString() : null;
    if (!(await this.#deps.comments.update(comment, { status, approvedAt }))) {
      throw new ConflictError('Yorum bu sırada değişti. Listeyi yenileyin.');
    }
  }

  async remove(id: string): Promise<void> {
    if (!(await this.#deps.comments.remove(await this.#get(id)))) {
      throw new ConflictError('Bu yorumun yanıtları var. Önce onları silin.');
    }
  }

  async #get(id: string): Promise<StoredComment> {
    const comment = await this.#deps.comments.getById(id);
    if (!comment) throw new NotFoundError('Yorum bulunamadı.');
    return comment;
  }
}
