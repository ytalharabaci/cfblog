import type { BuiltVersion, FinalizeDeployInput, Release, SetupState } from '../entities/deploy.ts';
import { ConflictError, UnavailableError, ValidationError } from '../errors/domain-error.ts';
import type {
  DeployBase,
  DeployLog,
  ManifestReader,
  ReleaseReader,
  VersionDeployer,
} from '../ports/publisher.ts';
import type { OwnerNotifications } from '../ports/notifier.ts';
import type { Clock } from '../ports/system.ts';

/** Yarıda kalan bir yayın bu süre sonunda yenisini engellemez. */
export const STALE_AFTER_MS = 5 * 60 * 1000;

export interface DeployServiceDeps {
  readonly log: DeployLog;
  readonly releases: ReleaseReader;
  readonly manifests: ManifestReader;
  readonly deployer: VersionDeployer;
  readonly notifications: OwnerNotifications;
  readonly clock: Clock;
}

export class DeployService {
  readonly #deps: DeployServiceDeps;

  constructor(deps: DeployServiceDeps) {
    this.#deps = deps;
  }

  async base(): Promise<DeployBase> {
    const release = await this.#release();
    return {
      baseDeployId: await this.#deps.log.latestId(),
      releaseId: release.id,
      protectedFiles: release.files,
    };
  }

  async setup(): Promise<SetupState> {
    const { log, releases } = this.#deps;
    const [latestId, install] = await Promise.all([log.latestId(), releases.install()]);
    return { needed: latestId === null, install };
  }

  async finalize(input: FinalizeDeployInput): Promise<void> {
    const { log, deployer, notifications, clock } = this.#deps;
    const release = await this.releaseFor(input);

    const now = clock.now();
    const started = await log.begin({
      id: input.deployId,
      kind: input.kind,
      baseDeployId: input.baseDeployId,
      filesChanged: input.filesChanged,
      startedAt: now.toISOString(),
      staleBefore: new Date(now.getTime() - STALE_AFTER_MS).toISOString(),
    });
    if (!started) throw new ConflictError('Bu sırada başka bir yayın yapılmış. Tekrar deneyin.');

    try {
      await deployer.activate(await deployer.upload(release, input));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Bilinmeyen hata';
      await log.finish(input.deployId, clock.now().toISOString(), message);
      throw error;
    }
    await log.finish(input.deployId, clock.now().toISOString(), null);
    notifications.send({ kind: 'published', filesChanged: input.filesChanged });
  }

  /** Derlemenin kurulu sürümle uyumlu ve eksiksiz olduğunu doğrular. */
  async releaseFor(input: Pick<BuiltVersion, 'releaseId' | 'deployId'>): Promise<Release> {
    const release = await this.#release();
    if (release.id !== input.releaseId) {
      throw new ConflictError('cfblog güncellendi. Sayfayı yenileyip tekrar yayınlayın.');
    }
    if (!(await this.#deps.manifests.exists(input.deployId))) {
      throw new ValidationError('Yayının dosya listesi bulunamadı.');
    }
    return release;
  }

  async #release(): Promise<Release> {
    const release = await this.#deps.releases.current();
    if (!release) throw new UnavailableError('Yayınlama hazır değil: kurulum tamamlanmamış.');
    return release;
  }
}
