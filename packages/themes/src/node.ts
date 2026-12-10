import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BUILT_IN_THEMES } from '@cfblog/core';
import { extendTheme, parsePackage, type SitePackage } from '@cfblog/renderer';

const BINARY = /\.(?:woff2|webp|avif|png)$/;

/** Dahili temayı diskten okur. Tarayıcıda kullanılmaz. */
export async function loadBuiltInTheme(
  name: (typeof BUILT_IN_THEMES)[number],
): Promise<SitePackage> {
  const theme = await readTheme(name);
  return name === 'minimal' ? theme : extendTheme(theme, await readTheme('minimal'));
}

async function readTheme(name: string): Promise<SitePackage> {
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
  return parsePackage(files);
}
