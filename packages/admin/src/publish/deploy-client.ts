import {
  composeManifest,
  contentTypeOf,
  countChanges,
  type DeployBase,
  type DeployKind,
  type DeployRecord,
  deployRecordSchema,
  fileUrlPath,
  hashFile,
  MAX_SITE_FILES,
  type SiteFile,
  siteManifestSchema,
  type SiteManifest,
  SITE_FILES_WARNING,
} from '@cfblog/core';
import type { BuiltSite } from '@cfblog/renderer';
import { z } from 'zod';
import type { ApiClient } from '../api/client.ts';

const baseSchema = z.object({
  baseDeployId: z.string().nullable(),
  releaseId: z.string(),
  protectedFiles: siteManifestSchema,
});
const sessionSchema = z.object({
  result: z.object({
    jwt: z.string(),
    buckets: z
      .array(z.array(z.string()))
      .nullish()
      .transform((value) => value ?? []),
  }),
});
const uploadSchema = z.object({ result: z.object({ jwt: z.string().nullish() }).nullish() });

/** Bir anlık site derlemesi ve onu bekleyen yazı. */
export interface ScheduledBuild {
  readonly postId: string;
  readonly postVersion: number;
  readonly build: () => Promise<BuiltSite>;
}

export type PublishStep = 'build' | 'upload' | 'finalize';
export type OnPublishProgress = (step: PublishStep, done: number, total: number) => void;

export interface PublishResult {
  readonly filesChanged: number;
  readonly warning: string | null;
}

/**
 * Siteyi derleyip yayınlar. Son adıma kadar canlı siteye dokunulmaz; yarıda kalırsa
 * eski sürüm yayında kalır.
 */
export class DeployClient {
  readonly #api: ApiClient;

  constructor(api: ApiClient) {
    this.#api = api;
  }

  async publish(
    kind: DeployKind,
    build: () => Promise<BuiltSite>,
    onProgress: OnPublishProgress,
  ): Promise<PublishResult> {
    // Derlemeden önce okunur: arada başka bir yayın olursa sunucu bunu fark eder.
    const base = await this.#base();
    const previous = await this.#previousManifest(base);
    const { payload, fileCount } = await this.#prepare(base, previous, await build(), onProgress);

    onProgress('finalize', 0, 1);
    await this.#api.send('/deploy/finalize', { method: 'POST', json: { ...payload, kind } });
    onProgress('finalize', 1, 1);
    return {
      filesChanged: payload.filesChanged,
      warning:
        fileCount > SITE_FILES_WARNING
          ? `Site ${fileCount} dosyaya ulaştı; ücretsiz planda sınır ${MAX_SITE_FILES}.`
          : null,
    };
  }

  /**
   * Her yazı için yayına alınmayı bekleyen bir sürüm yükler. Yazılar tarih sırasındadır;
   * her sürüm bir öncekinin yayında olduğu siteyi temel alır. Eski bekleyenler silinir.
   */
  async schedule(builds: readonly ScheduledBuild[], onProgress: OnPublishProgress): Promise<void> {
    await this.#api.send('/deploy/schedule', { method: 'DELETE' });
    if (builds.length === 0) return;
    const base = await this.#base();
    let previous = await this.#previousManifest(base);
    let { baseDeployId } = base;
    for (const { build, postId, postVersion } of builds) {
      const current = { ...base, baseDeployId };
      const built = await this.#prepare(current, previous, await build(), onProgress);
      await this.#api.send('/deploy/schedule', {
        method: 'POST',
        json: { ...built.payload, postId, postVersion },
      });
      previous = built.manifest;
      baseDeployId = built.payload.deployId;
    }
  }

  #base(): Promise<DeployBase> {
    return this.#api.get('/deploy/base', baseSchema);
  }

  /** Dosyaları Cloudflare'e yükler; yayına almaz. */
  async #prepare(
    base: DeployBase,
    previous: SiteManifest,
    site: BuiltSite,
    onProgress: OnPublishProgress,
  ) {
    const files = await hashSite(site);
    const manifest = composeManifest(files, base.protectedFiles);
    const fileCount = Object.keys(manifest).length;
    if (fileCount > MAX_SITE_FILES) {
      throw new Error(`Site ${fileCount} dosya; ücretsiz planda sınır ${MAX_SITE_FILES}.`);
    }

    const completionToken = await this.#upload(files, manifest, onProgress);

    const deployId = crypto.randomUUID();
    const { headers, redirects } = site;
    const record: DeployRecord = { files: manifest, headers, redirects };
    await this.#api.send(`/deploy/manifests/${deployId}`, { method: 'PUT', json: record });
    const payload = {
      deployId,
      baseDeployId: base.baseDeployId,
      releaseId: base.releaseId,
      filesChanged: countChanges(previous, manifest),
      completionToken,
      headers,
      redirects,
    };
    return { payload, manifest, fileCount };
  }

  async #previousManifest({ baseDeployId }: DeployBase): Promise<SiteManifest> {
    if (baseDeployId === null) return {};
    return (await this.#api.get(`/deploy/manifests/${baseDeployId}`, deployRecordSchema)).files;
  }

  /** Cloudflare yalnızca elinde olmayan dosyaları ister. */
  async #upload(
    files: ReadonlyMap<string, SiteFile>,
    manifest: SiteManifest,
    onProgress: OnPublishProgress,
  ): Promise<string> {
    const { result } = await this.#api.post('/deploy/session', { manifest }, sessionSchema);
    const pathByHash = new Map(Object.entries(manifest).map(([path, { hash }]) => [hash, path]));
    const total = result.buckets.flat().length;
    let done = 0;
    let token = result.jwt;

    onProgress('upload', 0, total);
    for (const bucket of result.buckets) {
      const form = new FormData();
      for (const hash of bucket) {
        const path = pathByHash.get(hash);
        if (path === undefined) throw new Error('Cloudflare listede olmayan bir dosya istedi.');
        const bytes = files.get(path)?.bytes ?? (await fetchLiveFile(path, hash));
        form.append(hash, new File([toBase64(bytes)], hash, { type: contentTypeOf(path) }));
      }
      const response = await this.#api.send('/deploy/upload', {
        method: 'POST',
        body: form,
        headers: { 'X-Upload-Token': result.jwt },
      });
      token = uploadSchema.parse(await response.json()).result?.jwt ?? token;
      done += bucket.length;
      onProgress('upload', done, total);
    }
    return token;
  }
}

async function hashSite(site: BuiltSite): Promise<ReadonlyMap<string, SiteFile>> {
  const entries = [...site.files].map(async ([file, content]) => {
    const path = `/${file}`;
    const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
    return [path, { bytes, hash: await hashFile(path, bytes) }] as const;
  });
  return new Map(await Promise.all(entries));
}

/** Panelin kendi dosyaları derlemede yoktur; gerekirse yayındaki kopyadan alınır. */
async function fetchLiveFile(path: string, hash: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(fileUrlPath(path), { cache: 'no-store' });
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!response.ok || (await hashFile(path, bytes)) !== hash) {
    throw new Error(`"${path}" yayından alınamadı. cfblog'u yeniden kurun.`);
  }
  return bytes;
}

function toBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}
