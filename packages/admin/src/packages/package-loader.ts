import { DEFAULT_THEME, type PackageRef, type SiteSettings, supportsEngine } from '@cfblog/core';
import type { SitePackage } from '@cfblog/renderer';
import { container } from '../container.ts';

/** Bir sürümün içeriği değişmez; oturum boyunca saklanır. */
const cache = new Map<string, Promise<SitePackage>>();
const keyOf = ({ name, version }: PackageRef) => `${name}@${version ?? ''}`;

export function loadPackage(ref: PackageRef): Promise<SitePackage> {
  const key = keyOf(ref);
  const cached = cache.get(key);
  if (cached) return cached;
  const loading = load(ref);
  cache.set(key, loading);
  loading.catch(() => cache.delete(key));
  return loading;
}

export function forgetPackage(ref: PackageRef): void {
  cache.delete(keyOf(ref));
}

/** Etkin tema ve açık eklentiler. */
export async function loadActivePackages({ theme, plugins }: SiteSettings): Promise<{
  readonly theme: SitePackage;
  readonly plugins: readonly SitePackage[];
}> {
  const [active, ...rest] = await Promise.all([loadTheme(theme), ...plugins.map(loadPackage)]);
  return { theme: active, plugins: rest };
}

export async function builtInThemes(): Promise<readonly SitePackage[]> {
  const { bundledThemes } = await import('@cfblog/themes/bundled');
  return bundledThemes();
}

async function loadTheme(ref: PackageRef): Promise<SitePackage> {
  const theme = await loadPackage(ref);
  if (ref.version === null) return theme;
  const { extendTheme } = await import('@cfblog/renderer');
  return extendTheme(theme, await loadPackage({ name: DEFAULT_THEME, version: null }));
}

async function load({ name, version }: PackageRef): Promise<SitePackage> {
  if (version === null) {
    const theme = (await builtInThemes()).find(({ manifest }) => manifest.name === name);
    if (!theme) throw new Error(`"${name}" teması bulunamadı. Görünüm sayfasından bir tema seçin.`);
    return theme;
  }
  const { readPackage } = await import('./read-package.ts');
  const pkg = readPackage(await container.api.packageFile(name, version));
  if (!supportsEngine(pkg.manifest.engine)) {
    throw new Error(`"${name}" paketi bu cfblog sürümüyle uyumlu değil.`);
  }
  return pkg;
}
