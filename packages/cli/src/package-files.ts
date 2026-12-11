import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import {
  CORE_VERSION,
  createPackageFiles,
  type PackageFiles as ReleaseFiles,
  type WorkerConfig,
  workerConfigSchema,
} from '@cfblog/core';
import type { Bytes } from './account.ts';

export interface PackageFiles extends ReleaseFiles {
  /** İlk yayına kadar geçerli güvenlik başlıkları. */
  readonly headers: string;
}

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
    version: CORE_VERSION,
    config: workerConfigSchema.parse(JSON.parse(await text('worker.config.json'))),
    worker: await read('worker.js'),
    headers: await text('headers.txt'),
    panel,
  });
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
