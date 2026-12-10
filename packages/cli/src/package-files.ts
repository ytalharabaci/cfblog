import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { CORE_VERSION, hashFile, type Release, type SiteManifest } from '@cfblog/core';
import { z } from 'zod';
import type { Bytes } from './account.ts';

/** Yayınlanacak cfblog sürümü: Worker, panel ve ayar şablonu. */
export interface PackageFiles {
  readonly id: string;
  readonly version: string;
  readonly config: WorkerConfig;
  readonly worker: Bytes;
  /** Anahtarlar `/admin/` ile başlar. */
  readonly panel: ReadonlyMap<string, Bytes>;
  readonly manifest: SiteManifest;
  /** İlk yayına kadar geçerli güvenlik başlıkları. */
  readonly headers: string;
}

const configSchema = z.looseObject({
  name: z.string(),
  compatibilityDate: z.iso.date(),
  assets: z.looseObject({ runWorkerFirst: z.array(z.string()) }),
  env: z.record(z.string(), z.looseObject({ type: z.string() })),
});
export type WorkerConfig = z.infer<typeof configSchema>;

/** npm paketinin içindeki dosyaları okur. */
export async function readPackageFiles(folder: string): Promise<PackageFiles> {
  const read = async (name: string): Promise<Bytes> =>
    new Uint8Array(await readFile(join(folder, name)));
  const text = async (name: string) => new TextDecoder().decode(await read(name));

  const panel = new Map<string, Bytes>();
  const panelFolder = join(folder, 'panel');
  for (const entry of await readdir(panelFolder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const name = `/${relative(panelFolder, path).split(sep).join('/')}`;
    panel.set(name, new Uint8Array(await readFile(path)));
  }
  return createPackageFiles({
    config: configSchema.parse(JSON.parse(await text('worker.config.json'))),
    worker: await read('worker.js'),
    headers: await text('headers.txt'),
    panel,
  });
}

export async function createPackageFiles(
  files: Pick<PackageFiles, 'config' | 'worker' | 'headers' | 'panel'>,
): Promise<PackageFiles> {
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
  return {
    ...files,
    id: `${CORE_VERSION}-${digest.slice(0, 8)}`,
    version: CORE_VERSION,
    manifest,
  };
}

export interface WorkerOptions {
  readonly domains: readonly string[];
  readonly secretNames: readonly string[];
  /** Bildirim e-postasının gidebileceği tek adres. */
  readonly notifyEmail: string | null;
}

/** Yalnızca bu kurulumda karşılığı olan binding'ler kalır; eksik secret deploy'u durdurur. */
export function workerConfig({ config }: PackageFiles, options: WorkerOptions): WorkerConfig {
  const { domains, secretNames, notifyEmail } = options;
  const env = Object.entries(config.env).flatMap(([name, binding]) => {
    if (binding.type === 'secret') return secretNames.includes(name) ? [[name, binding]] : [];
    if (binding.type !== 'send-email') return [[name, binding]];
    return notifyEmail === null ? [] : [[name, { ...binding, destinationAddress: notifyEmail }]];
  });
  return { ...config, domains, env: Object.fromEntries(env) as WorkerConfig['env'] };
}

/** Panelin yayın yaparken kullandığı kayıt. */
export function releaseOf(files: PackageFiles, config: WorkerConfig): Release {
  return {
    id: files.id,
    version: files.version,
    bundleKey: `system/worker/${files.id}/index.js`,
    mainModule: 'index.js',
    compatibilityDate: config.compatibilityDate,
    runWorkerFirst: config.assets.runWorkerFirst,
    bindings: Object.keys(config.env),
    files: files.manifest,
  };
}
