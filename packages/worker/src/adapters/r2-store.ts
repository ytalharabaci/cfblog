import {
  bundleKey,
  ConflictError,
  type InstallInfo,
  installInfoSchema,
  type ManifestReader,
  mediaFileMime,
  type MediaFileStore,
  type Release,
  releaseSchema,
  type ReleaseReader,
  type ReleaseWriter,
} from '@cfblog/core';

const RELEASE_KEY = 'system/release.json';
const INSTALL_KEY = 'system/install.json';
const STATS_KEY = 'system/stats.json';
const manifestKey = (deployId: string) => `system/manifests/${deployId}.json`;

export class R2MediaFiles implements MediaFileStore {
  readonly #bucket: R2Bucket;

  constructor(bucket: R2Bucket) {
    this.#bucket = bucket;
  }

  async exists(key: string): Promise<boolean> {
    return (await this.#bucket.head(key)) !== null;
  }

  async delete(keys: readonly string[]): Promise<void> {
    await this.#bucket.delete([...keys]);
  }

  read(key: string): Promise<R2ObjectBody | null> {
    return this.#bucket.get(key);
  }

  /** Dosyalar sonsuza dek önbelleğe alındığı için var olanın üzerine yazılmaz. */
  async write(key: string, body: ReadableStream): Promise<void> {
    const saved = await this.#bucket.put(key, body, {
      onlyIf: new Headers({ 'If-None-Match': '*' }),
      httpMetadata: {
        contentType: mediaFileMime(key) ?? 'application/octet-stream',
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });
    if (saved === null) throw new ConflictError('Bu görsel zaten yüklenmiş.');
  }
}

export class R2SystemStore implements ReleaseReader, ReleaseWriter, ManifestReader {
  readonly #bucket: R2Bucket;

  constructor(bucket: R2Bucket) {
    this.#bucket = bucket;
  }

  async current(): Promise<Release | null> {
    const object = await this.#bucket.get(RELEASE_KEY);
    return object ? releaseSchema.parse(await object.json()) : null;
  }

  async writeRelease(release: Release): Promise<void> {
    await this.#bucket.put(RELEASE_KEY, JSON.stringify(release), {
      httpMetadata: { contentType: 'application/json' },
    });
  }

  async writeBundle(releaseId: string, body: ReadableStream): Promise<void> {
    await this.#bucket.put(bundleKey(releaseId), body, {
      httpMetadata: { contentType: 'application/javascript' },
    });
  }

  async install(): Promise<InstallInfo | null> {
    const object = await this.#bucket.get(INSTALL_KEY);
    return object ? installInfoSchema.parse(await object.json()) : null;
  }

  async exists(deployId: string): Promise<boolean> {
    return (await this.#bucket.head(manifestKey(deployId))) !== null;
  }

  readManifest(deployId: string): Promise<R2ObjectBody | null> {
    return this.#bucket.get(manifestKey(deployId));
  }

  async writeManifest(deployId: string, body: ReadableStream): Promise<void> {
    await this.#bucket.put(manifestKey(deployId), body, {
      httpMetadata: { contentType: 'application/json' },
    });
  }

  async readStats(): Promise<string | null> {
    return (await (await this.#bucket.get(STATS_KEY))?.text()) ?? null;
  }

  async writeStats(json: string): Promise<void> {
    await this.#bucket.put(STATS_KEY, json, {
      httpMetadata: { contentType: 'application/json' },
    });
  }

  readBundle(release: Release): Promise<R2ObjectBody | null> {
    return this.#bucket.get(release.bundleKey);
  }
}
