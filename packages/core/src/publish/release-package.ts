import { z } from 'zod';
import type { Release, SiteManifest } from '../entities/deploy.ts';
import { hashFile } from './manifest.ts';

/** cfblog paketindeki `worker.config.json`. */
export const workerConfigSchema = z.looseObject({
  name: z.string(),
  compatibilityDate: z.iso.date(),
  assets: z.looseObject({ runWorkerFirst: z.array(z.string()) }),
  env: z.record(z.string(), z.looseObject({ type: z.string() })),
});
export type WorkerConfig = z.infer<typeof workerConfigSchema>;

/** Yayınlanacak cfblog sürümü: Worker, panel ve ayar şablonu. */
export interface PackageFiles {
  readonly id: string;
  readonly version: string;
  readonly config: WorkerConfig;
  readonly worker: Uint8Array<ArrayBuffer>;
  /** Anahtarlar `/admin/` ile başlar. */
  readonly panel: ReadonlyMap<string, Uint8Array<ArrayBuffer>>;
  readonly manifest: SiteManifest;
}

export async function createPackageFiles<
  T extends Pick<PackageFiles, 'version' | 'config' | 'worker' | 'panel'>,
>(files: T): Promise<T & PackageFiles> {
  const manifest = Object.fromEntries(
    await Promise.all(
      [...files.panel].map(
        async ([path, bytes]) =>
          [path, { hash: await hashFile(path, bytes), size: bytes.length }] as const,
      ),
    ),
  );
  const parts = Object.entries(manifest).map(([path, { hash }]) => `${path} ${hash}`);
  const worker = await hashFile('worker.js', files.worker);
  const summary = new TextEncoder().encode([worker, ...parts.sort()].join('\n'));
  const digest = await hashFile('x', summary);
  return { ...files, id: `${files.version}-${digest.slice(0, 8)}`, manifest };
}

/** Sürümün Worker paketinin kapalı depodaki yolu. */
export function bundleKey(releaseId: string): string {
  return `system/worker/${releaseId}/index.js`;
}

/** Panelin yayın yaparken kullandığı kayıt. */
export function releaseOf(files: PackageFiles, config: WorkerConfig): Release {
  return {
    id: files.id,
    version: files.version,
    bundleKey: bundleKey(files.id),
    mainModule: 'index.js',
    compatibilityDate: config.compatibilityDate,
    runWorkerFirst: config.assets.runWorkerFirst,
    bindings: Object.keys(config.env),
    files: files.manifest,
  };
}

/** Sayıca karşılaştırır: 0.10.0, 0.9.0'dan yenidir. */
export function isNewerVersion(version: string, than: string): boolean {
  return version.localeCompare(than, 'en', { numeric: true }) > 0;
}
