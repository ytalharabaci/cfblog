import {
  CORE_VERSION,
  createPackageFiles,
  isNewerVersion,
  type PackageFiles,
  type Release,
  releaseOf,
  type WorkerConfig,
  workerConfigSchema,
} from '@cfblog/core';
import { z } from 'zod';
import { readTarball } from './read-tarball.ts';

const REGISTRY = 'https://registry.npmjs.org/cfblog';
const PANEL_FOLDER = 'files/panel';

const versionSchema = z.string().regex(/^\d+\.\d+\.\d+$/);

const latestSchema = z.object({
  version: versionSchema,
  // Eksik veya bozuk not güncellemeyi engellememeli.
  releaseNotes: z.array(z.object({ version: versionSchema, notes: z.array(z.string()) })).catch([]),
  dist: z.object({
    tarball: z.string().startsWith(`${REGISTRY}/-/`),
    integrity: z.string().startsWith('sha512-'),
  }),
});
export type NewRelease = z.infer<typeof latestSchema>;

/** `panelFrom`: panelden bu pakete geçebilen en eski sürüm. */
const updateRulesSchema = z.object({ panelFrom: z.string() });

/** Yayımlanan son sürüm kuruludan yeniyse döner. */
export async function findNewRelease(): Promise<NewRelease | null> {
  const response = await fetch(`${REGISTRY}/latest`);
  if (!response.ok) return null;
  const latest = latestSchema.parse(await response.json());
  if (!isNewerVersion(latest.version, CORE_VERSION)) return null;
  // Sürüm atlanmış olabilir; aradaki sürümlerin notları da gösterilir.
  const releaseNotes = latest.releaseNotes.filter(({ version }) =>
    isNewerVersion(version, CORE_VERSION),
  );
  return { ...latest, releaseNotes };
}

/** Paketi npm'den indirir; npm'in bildirdiği özeti tutmuyorsa kullanmaz. */
export async function downloadRelease({ version, dist }: NewRelease): Promise<PackageFiles> {
  const response = await fetch(dist.tarball);
  if (!response.ok) throw new Error('Yeni sürüm indirilemedi. Biraz sonra yeniden deneyin.');
  const tarball = new Uint8Array(await response.arrayBuffer());
  if ((await sha512(tarball)) !== dist.integrity) {
    throw new Error('İndirilen paket npm kaydıyla uyuşmuyor. Kurulmadı.');
  }

  const files = await readTarball(tarball);
  const read = (name: string) => {
    const bytes = files.get(name);
    if (!bytes) throw needsTerminal();
    return bytes;
  };
  const json = (name: string): unknown => JSON.parse(new TextDecoder().decode(read(name)));
  const { panelFrom } = updateRulesSchema.parse(json('files/update.json'));
  if (isNewerVersion(panelFrom, CORE_VERSION)) throw needsTerminal();

  const panel = new Map(
    [...files]
      .filter(([name]) => name.startsWith(`${PANEL_FOLDER}/admin/`))
      .map(([name, bytes]) => [name.slice(PANEL_FOLDER.length), bytes]),
  );
  if (!panel.has('/admin/index.html')) throw new Error('İndirilen pakette panel yok.');
  return createPackageFiles({
    version,
    config: workerConfigSchema.parse(json('files/worker.config.json')),
    worker: read('files/worker.js'),
    panel,
  });
}

/** Binding'ler kurulu sürümden devralınır; panel yenisini oluşturamaz. */
export function releaseFor(files: PackageFiles, installed: readonly string[]): Release {
  const env = Object.entries(files.config.env).filter(([name, { type }]) => {
    if (installed.includes(name)) return true;
    if (type === 'secret' || type === 'send-email') return false;
    throw needsTerminal();
  });
  const config: WorkerConfig = { ...files.config, env: Object.fromEntries(env) };
  return releaseOf(files, config);
}

function needsTerminal(): Error {
  return new Error(
    'Bu sürüm panelden kurulamıyor. Bilgisayarınızda bir kez "npx cfblog@latest update" çalıştırın.',
  );
}

async function sha512(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-512', bytes));
  return `sha512-${btoa(String.fromCharCode(...digest))}`;
}
