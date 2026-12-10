import type { ScheduleVersionInput } from '../entities/deploy.ts';
import { ConflictError, ValidationError } from '../errors/domain-error.ts';
import type { OwnerNotifications } from '../ports/notifier.ts';
import type { DeployLog, VersionDeployer } from '../ports/publisher.ts';
import type { PendingRecord, ScheduledPost, ScheduleStore } from '../ports/schedule.ts';
import type { Clock } from '../ports/system.ts';
import { type DeployService, STALE_AFTER_MS } from './deploy-service.ts';

/** Cron'un bir çalışmada yayınlayacağı en çok sürüm. */
const MAX_PER_RUN = 3;

const OUTDATED =
  'Zamanlandıktan sonra site veya yazı değişmiş. Panele girip "Şimdi hazırla" düğmesini kullanın.';

export interface ScheduleServiceDeps {
  readonly store: ScheduleStore;
  readonly deploys: DeployService;
  readonly log: DeployLog;
  readonly deployer: VersionDeployer;
  readonly notifications: OwnerNotifications;
  readonly clock: Clock;
}

export interface ScheduledPostStatus extends ScheduledPost {
  /** Zamanı gelince yayına alınacak geçerli bir sürümü var mı? */
  readonly isReady: boolean;
}

/**
 * Zamanlanmış yazılar. Her biri için site, o yazının yayınlanacağı andaki haliyle önceden
 * derlenip yayına alınmamış bir Worker sürümü olarak yüklenir. Sürümler zincirdir: biri
 * ancak bir öncekinin yayında olduğu siteye uygulanır; araya giren her yayın zinciri bozar.
 */
export class ScheduleService {
  readonly #deps: ScheduleServiceDeps;

  constructor(deps: ScheduleServiceDeps) {
    this.#deps = deps;
  }

  async status(): Promise<readonly ScheduledPostStatus[]> {
    const { store, log } = this.#deps;
    const [posts, pending, latestId] = await Promise.all([
      store.scheduledPosts(),
      store.pending(),
      log.latestId(),
    ]);
    const ready = new Set<string>();
    let expected = latestId;
    for (const version of pending) {
      if (!version.isCurrent || version.baseDeployId !== expected) break;
      ready.add(version.postId);
      expected = version.id;
    }
    return posts.map((post) => ({ ...post, isReady: ready.has(post.id) }));
  }

  async clear(): Promise<void> {
    await this.#deps.store.clear();
  }

  /** Sürümü yükler ama yayına almaz. */
  async add(input: ScheduleVersionInput): Promise<void> {
    const { store, deploys, deployer, log, clock } = this.#deps;
    const [posts, pending, latestId] = await Promise.all([
      store.scheduledPosts(),
      store.pending(),
      log.latestId(),
    ]);
    const post = posts.find(({ id }) => id === input.postId);
    if (post?.version !== input.postVersion) {
      throw new ConflictError('Yazı bu sırada değişti. Sayfayı yenileyip tekrar deneyin.');
    }
    if (input.baseDeployId !== (pending.at(-1)?.id ?? latestId)) {
      throw new ConflictError('Bu sırada başka bir yayın yapılmış. Tekrar deneyin.');
    }
    if (pending.some(({ publishAt }) => publishAt > post.publishAt)) {
      throw new ValidationError('Zamanlanmış yazılar tarih sırasıyla hazırlanmalıdır.');
    }
    const release = await deploys.releaseFor(input);
    const versionId = await deployer.upload(release, input);
    const { deployId: id, postId, postVersion, baseDeployId, filesChanged } = input;
    const { publishAt } = post;
    await store.add(
      { id, postId, postVersion, publishAt, baseDeployId, versionId, filesChanged },
      clock.now().toISOString(),
    );
  }

  /** Zamanı gelenleri yayına alır. Geçersiz bir sürüm hiçbir koşulda yayınlanmaz. */
  async publishDue(): Promise<void> {
    const { store, clock } = this.#deps;
    const now = clock.now().toISOString();
    const due = (await store.pending()).filter(({ publishAt }) => publishAt <= now);
    for (const version of due.slice(0, MAX_PER_RUN)) {
      // Sıradakiler bunun üzerine derlendi; biri yayınlanamazsa gerisi de bekler.
      if (!(await this.#publish(version))) return;
    }
  }

  async #publish(version: PendingRecord): Promise<boolean> {
    const { store, log, deployer, clock } = this.#deps;
    if (!version.isCurrent || (await log.latestId()) !== version.baseDeployId) {
      await this.#reportOnce(version, OUTDATED);
      return false;
    }
    const now = clock.now();
    const started = await log.begin({
      id: version.id,
      kind: 'scheduled',
      baseDeployId: version.baseDeployId,
      filesChanged: version.filesChanged,
      startedAt: now.toISOString(),
      staleBefore: new Date(now.getTime() - STALE_AFTER_MS).toISOString(),
    });
    // Başka bir yayın sürüyor; sonraki çalışmada yeniden denenir.
    if (!started) return false;

    try {
      await deployer.activate(version.versionId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Bilinmeyen hata';
      await log.finish(version.id, clock.now().toISOString(), message);
      await this.#reportOnce(version, message);
      return false;
    }
    await store.complete(version, clock.now().toISOString());
    this.#deps.notifications.send({ kind: 'published', filesChanged: version.filesChanged });
    return true;
  }

  async #reportOnce(version: PendingRecord, reason: string): Promise<void> {
    if (version.problem !== null) return;
    await this.#deps.store.setProblem(version.id, reason);
    this.#deps.notifications.send({
      kind: 'schedule_failed',
      postTitle: version.postTitle,
      reason,
    });
  }
}
