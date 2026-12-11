import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';

export interface IslandBundle {
  readonly loader: string;
  readonly visit: string;
  readonly islands: Readonly<Record<string, string>>;
}

const ISLANDS = [
  'code',
  'tabs',
  'embed',
  'zoom',
  'search',
  'comments',
  'like',
  'share',
  'reading',
] as const;

/** Her island'ı bağımsız, küçültülmüş tek bir dosyaya çevirir. */
export async function bundleIslands(): Promise<IslandBundle> {
  const [loader, visit, ...codes] = await Promise.all(
    ['loader', 'visit', ...ISLANDS].map(bundleEntry),
  );
  return {
    loader: loader ?? '',
    visit: visit ?? '',
    islands: Object.fromEntries(ISLANDS.map((name, index) => [name, codes[index] ?? ''])),
  };
}

async function bundleEntry(name: string): Promise<string> {
  const build = await rolldown({
    input: fileURLToPath(new URL(`../entries/${name}.ts`, import.meta.url)),
    platform: 'browser',
  });
  try {
    const { output } = await build.generate({ format: 'esm', minify: true });
    return output[0].code;
  } finally {
    await build.close();
  }
}
