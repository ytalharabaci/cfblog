import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';

export interface IslandBundle {
  readonly loader: string;
  readonly islands: Readonly<Record<string, string>>;
}

const ISLANDS = ['code', 'tabs', 'embed', 'zoom', 'search'] as const;

/** Her island'ı bağımsız, küçültülmüş tek bir dosyaya çevirir. */
export async function bundleIslands(): Promise<IslandBundle> {
  const [loader, ...codes] = await Promise.all(['loader', ...ISLANDS].map(bundleEntry));
  return {
    loader: loader ?? '',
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
