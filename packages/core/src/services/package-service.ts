import {
  BUILT_IN_THEMES,
  type PackageManifest,
  type StoredPackage,
  supportsEngine,
} from '../entities/package.ts';
import { ConflictError, NotFoundError, ValidationError } from '../errors/domain-error.ts';
import type { PackageFileStore, PackageReader, PackageWriter } from '../ports/package.ts';
import type { SettingsReader } from '../ports/settings.ts';
import type { Clock } from '../ports/system.ts';

export interface PackageServiceDeps {
  readonly reader: PackageReader;
  readonly writer: PackageWriter;
  readonly files: PackageFileStore;
  readonly settings: SettingsReader;
  readonly clock: Clock;
}

/** Yüklenmiş tema ve eklentiler. Zip'in içine bakmaz; onu panel açıp doğrular. */
export class PackageService {
  readonly #deps: PackageServiceDeps;

  constructor(deps: PackageServiceDeps) {
    this.#deps = deps;
  }

  list(): Promise<readonly StoredPackage[]> {
    return this.#deps.reader.list();
  }

  /** Kayıtlı bir sürümün dosyası değiştirilemez. */
  async assertNew(name: string, version: string): Promise<void> {
    if (BUILT_IN_THEMES.some((builtIn) => builtIn === name)) {
      throw new ConflictError('Bu ad dahili bir temaya ait. Paketin adını değiştirin.');
    }
    if (await this.#deps.reader.has(name, version)) {
      throw new ConflictError('Bu sürüm zaten yüklü. Paketin sürüm numarasını artırın.');
    }
  }

  /** Dosya önceden yüklenmiş olmalıdır. */
  async create(manifest: PackageManifest): Promise<StoredPackage> {
    const { name, version, engine } = manifest;
    await this.assertNew(name, version);
    if (!supportsEngine(engine)) {
      throw new ValidationError('Paket bu cfblog sürümüyle uyumlu değil.');
    }
    if (!(await this.#deps.files.exists(name, version))) {
      throw new ValidationError('Paketin dosyası yüklenmemiş.');
    }
    const createdAt = this.#deps.clock.now().toISOString();
    await this.#deps.writer.insert(manifest, createdAt);
    return { manifest, createdAt };
  }

  async delete(name: string, version: string): Promise<void> {
    if (!(await this.#deps.reader.has(name, version))) {
      throw new NotFoundError('Paket bulunamadı.');
    }
    const { theme, plugins } = await this.#deps.settings.get();
    const isActive = [theme, ...plugins].some(
      (ref) => ref.name === name && ref.version === version,
    );
    if (isActive) throw new ConflictError('Kullanımdaki paket silinemez.');
    await this.#deps.writer.delete(name, version);
    await this.#deps.files.delete(name, version);
  }
}
