import type { SiteManifest } from '../entities/deploy.ts';
import { ValidationError } from '../errors/domain-error.ts';
import { fileExtension } from './content-type.ts';

export interface SiteFile {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly hash: string;
}

/** Panel dosyaları yalnızca sürüm güncellemesiyle değişir. */
export function isProtectedPath(path: string): boolean {
  return path.startsWith('/admin/');
}

export async function hashFile(path: string, bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  // Uzantı da özete girer: aynı içerik farklı türle sunulabilir.
  const suffix = new TextEncoder().encode(fileExtension(path));
  const input = new Uint8Array(bytes.length + suffix.length);
  input.set(bytes);
  input.set(suffix, bytes.length);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
  return Array.from(digest.subarray(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Site dosyalarını panel dosyalarıyla birleştirir. Derlemede olmayan eski sayfalar düşer. */
export function composeManifest(
  site: ReadonlyMap<string, SiteFile>,
  protectedFiles: SiteManifest,
): SiteManifest {
  const manifest: Record<string, { hash: string; size: number }> = {};
  for (const [path, { hash, bytes }] of site) {
    if (isProtectedPath(path)) {
      throw new ValidationError(`Site derlemesi "${path}" dosyasını yazamaz.`);
    }
    manifest[path] = { hash, size: bytes.length };
  }
  return { ...manifest, ...protectedFiles };
}

/** Eklenen, değişen ve silinen dosya sayısı. */
export function countChanges(before: SiteManifest, after: SiteManifest): number {
  const paths = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...paths].filter((path) => before[path]?.hash !== after[path]?.hash).length;
}

/** Dosyanın yayındaki adresi: `/admin/index.html` → `/admin/` */
export function fileUrlPath(path: string): string {
  return path.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
}
