import { z } from 'zod';
import { CORE_MESSAGES } from './core-messages.ts';

export const themeManifestSchema = z.object({
  name: z.string().regex(/^[a-z0-9-]+$/),
  version: z.string().regex(/^\d+\.\d+\.\d+(?:-[\w.]+)?$/),
  author: z.string().default(''),
  engine: z.string(),
  type: z.literal('theme'),
});

const localeSchema = z.record(z.string(), z.string());

export interface ThemePackage {
  readonly manifest: z.infer<typeof themeManifestSchema>;
  /** Anahtar: `templates/` veya `partials/` altındaki, uzantısız ad. */
  readonly templates: Readonly<Record<string, string>>;
  readonly assets: ReadonlyMap<string, string | Uint8Array<ArrayBuffer>>;
  readonly locales: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

/** Paketin içindeki dosyalardan tema oluşturur; dosyaların nereden geldiğini bilmez. */
export function parseThemePackage(
  files: ReadonlyMap<string, string | Uint8Array<ArrayBuffer>>,
): ThemePackage {
  const templates: Record<string, string> = {};
  const assets = new Map<string, string | Uint8Array<ArrayBuffer>>();
  const locales: Record<string, Record<string, string>> = {};

  for (const [path, content] of files) {
    const template = /^(?:templates|partials)\/(.+)\.liquid$/.exec(path)?.[1];
    const asset = /^assets\/(.+)$/.exec(path)?.[1];
    const locale = /^locales\/([\w-]+)\.json$/.exec(path)?.[1];
    if (template) templates[template] = asText(content);
    else if (asset) assets.set(asset, content);
    else if (locale) locales[locale] = localeSchema.parse(JSON.parse(asText(content)));
  }
  const manifest = files.get('theme.json');
  if (manifest === undefined) throw new Error('Tema paketinde theme.json yok.');
  return {
    manifest: themeManifestSchema.parse(JSON.parse(asText(manifest))),
    templates,
    assets,
    locales,
  };
}

function asText(content: string | Uint8Array): string {
  return typeof content === 'string' ? content : new TextDecoder().decode(content);
}

export function themeBasePath(theme: ThemePackage): string {
  return `/_theme/${theme.manifest.name}/${theme.manifest.version}/`;
}

export type Translate = (key: string, params?: Readonly<Record<string, unknown>>) => string;

export function createTranslator(theme: ThemePackage, language: string): Translate {
  const base = language.split('-')[0] ?? language;
  const chain = [
    theme.locales[language],
    theme.locales[base],
    CORE_MESSAGES[base],
    theme.locales['en'],
    CORE_MESSAGES['en'],
  ];
  return (key, params = {}) => {
    const message = chain.find((locale) => locale?.[key] !== undefined)?.[key] ?? key;
    return message.replace(/\{(\w+)\}/g, (match, name: string) =>
      name in params ? String(params[name]) : match,
    );
  };
}
