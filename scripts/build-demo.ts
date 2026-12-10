import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createBlocks } from '@cfblog/blocks';
import { createShikiHighlighter } from '@cfblog/blocks/highlighter';
import { loadBlockStyles } from '@cfblog/blocks/node';
import { bundleIslands } from '@cfblog/islands/node';
import { buildSite } from '@cfblog/renderer';
import { loadBuiltInTheme } from '@cfblog/themes/node';
import { demoSnapshot } from './demo-content.ts';

const OUTPUT = join(import.meta.dirname, '..', 'dist-demo');

const { files, headers, redirects } = await buildSite(demoSnapshot, {
  theme: await loadBuiltInTheme('minimal'),
  // Demo içeriği bu depodadır ve güvenilirdir. Gerçek yayında DOMPurify kullanılır.
  sanitizer: { sanitize: (html) => html },
  blocks: createBlocks({ language: 'tr', highlight: createShikiHighlighter() }),
  core: { blockStyles: await loadBlockStyles(), ...(await bundleIslands()) },
  now: new Date(),
});

await rm(OUTPUT, { recursive: true, force: true });
for (const [path, content] of [
  ...files,
  ['_headers', headers],
  ['_redirects', redirects],
] as const) {
  const target = join(OUTPUT, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content);
}
console.log(`${files.size} dosya dist-demo/ klasörüne yazıldı.`);
