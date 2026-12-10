import { readFile } from 'node:fs/promises';

/** Blokların stilini diskten okur. Tarayıcıda kullanılmaz. */
export function loadBlockStyles(): Promise<string> {
  return readFile(new URL('../styles/blocks.css', import.meta.url), 'utf8');
}
