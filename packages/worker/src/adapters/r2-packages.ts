import { packageFileKey, type PackageFileStore } from '@cfblog/core';

export class R2Packages implements PackageFileStore {
  readonly #bucket: R2Bucket;

  constructor(bucket: R2Bucket) {
    this.#bucket = bucket;
  }

  async exists(name: string, version: string): Promise<boolean> {
    return (await this.#bucket.head(packageFileKey(name, version))) !== null;
  }

  async delete(name: string, version: string): Promise<void> {
    await this.#bucket.delete(packageFileKey(name, version));
  }

  read(name: string, version: string): Promise<R2ObjectBody | null> {
    return this.#bucket.get(packageFileKey(name, version));
  }

  async write(name: string, version: string, body: ReadableStream): Promise<void> {
    await this.#bucket.put(packageFileKey(name, version), body, {
      httpMetadata: { contentType: 'application/zip' },
    });
  }
}
