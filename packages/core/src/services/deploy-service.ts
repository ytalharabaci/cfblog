import type {
  BuiltVersion,
  DeployKind,
  FinalizeDeployInput,
  Release,
  SetupState,
  UpdateInput,
} from '../entities/deploy.ts';
import { ConflictError, UnavailableError, ValidationError } from '../errors/domain-error.ts';
import type {
  DeployBase,
  DeployLog,
  ManifestReader,
  ReleaseReader,
  ReleaseWriter,
  VersionDeployer,
} from '../ports/publisher.ts';
import type { OwnerNotifications } from '../ports/notifier.ts';
import type { Clock } from '../ports/system.ts';
import { isProtectedPath } from '../publish/manifest.ts';
import { bundleKey, isNewerVersion } from '../publish/release-package.ts';

/** Yarıda kalan bir yayın bu süre sonunda yenisini engellemez. */
export const STALE_AFTER_MS = 5 * 60 * 1000;

export interface DeployServiceDeps {
  readonly log: DeployLog;
  readonly releases: ReleaseReader & ReleaseWriter;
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
      bindings: release.bindings,
    };
  }

  async setup(): Promise<SetupState> {
    const { log, releases } = this.#deps;
    const [latestId, install] = await Promise.all([log.latestId(), releases.install()]);
    return { needed: latestId === null, install };
  }

  async finalize(input: FinalizeDeployInput): Promise<void> {
    await this.#deploy(await this.releaseFor(input), input, input.kind);
    this.#deps.notifications.send({ kind: 'published', filesChanged: input.filesChanged });
  }

  async update(input: UpdateInput): Promise<void> {
    const current = await this.releaseFor(input);
    const { release } = input;
    if (!isNewerVersion(release.version, current.version)) {
      throw new ConflictError('cfblog zaten güncel. Sayfayı yenileyin.');
    }
    const isValid =
      release.bundleKey === bundleKey(release.id) &&
      release.bindings.every((name) => current.bindings.includes(name)) &&
      Object.keys(release.files).every(isProtectedPath);
    if (!isValid) throw new ValidationError('Güncelleme paketi geçersiz.');

    await this.#deploy(release, input, 'rebuild');
    // Yayından sonra yazılır: deploy başarısızsa eski sürümün kaydı geçerli kalır.
    await this.#deps.releases.writeRelease(release);
  }

  async #deploy(
    release: Release,
    input: Omit<BuiltVersion, 'releaseId'>,
    kind: DeployKind,
  ): Promise<void> {
    const { log, deployer, clock } = this.#deps;
    const now = clock.now();
    const started = await log.begin({
      id: input.deployId,
      kind,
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
