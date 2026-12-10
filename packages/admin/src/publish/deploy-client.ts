import {
  composeManifest,
  contentTypeOf,
  countChanges,
  type DeployBase,
  type DeployKind,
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
    const base = await this.#api.get('/deploy/base', baseSchema);
    const site = await build();
    const files = await hashSite(site);
    const manifest = composeManifest(files, base.protectedFiles);
    const fileCount = Object.keys(manifest).length;
    if (fileCount > MAX_SITE_FILES) {
      throw new Error(`Site ${fileCount} dosya; ücretsiz planda sınır ${MAX_SITE_FILES}.`);
    }

    const filesChanged = countChanges(await this.#previousManifest(base), manifest);
    const completionToken = await this.#upload(files, manifest, onProgress);

    onProgress('finalize', 0, 1);
    const deployId = crypto.randomUUID();
    await this.#api.send(`/deploy/manifests/${deployId}`, { method: 'PUT', json: manifest });
    await this.#api.send('/deploy/finalize', {
      method: 'POST',
      json: {
        deployId,
        baseDeployId: base.baseDeployId,
        releaseId: base.releaseId,
        kind,
        filesChanged,
        completionToken,
        headers: site.headers,
        redirects: site.redirects,
      },
    });
    onProgress('finalize', 1, 1);
    return {
      filesChanged,
      warning:
        fileCount > SITE_FILES_WARNING
          ? `Site ${fileCount} dosyaya ulaştı; ücretsiz planda sınır ${MAX_SITE_FILES}.`
          : null,
    };
  }

  async #previousManifest({ baseDeployId }: DeployBase): Promise<SiteManifest> {
    if (baseDeployId === null) return {};
    return this.#api.get(`/deploy/manifests/${baseDeployId}`, siteManifestSchema);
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
