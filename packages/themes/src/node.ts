import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseThemePackage, type ThemePackage } from '@cfblog/renderer';

const BINARY = /\.(?:woff2|webp|avif|png)$/;

/** Dahili temayı diskten okur. Tarayıcıda kullanılmaz. */
export async function loadBuiltInTheme(name: 'minimal'): Promise<ThemePackage> {
  const root = fileURLToPath(new URL(`../${name}/`, import.meta.url));
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const files = new Map<string, string | Uint8Array<ArrayBuffer>>();
  for (const entry of entries.filter((e) => e.isFile())) {
    const path = join(entry.parentPath, entry.name);
    const key = relative(root, path).split(sep).join('/');
    files.set(
      key,
      BINARY.test(key) ? new Uint8Array(await readFile(path)) : await readFile(path, 'utf8'),
    );
  }
  return parseThemePackage(files);
}
