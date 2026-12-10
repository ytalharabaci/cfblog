import type { SiteSettings } from '@cfblog/core';
import type { ImageFinder } from '../site/media-resolver.ts';
import type { PageView } from '../site/page-view.ts';
import { createLiquid } from './liquid.ts';
import { settingsCss, templateSettings } from './package-settings.ts';
import { createTranslator, mountPackage, type SitePackage } from './theme-package.ts';

/** Açık eklentiler, kullanıma hazır. Eklentinin kendi kodu yoktur; yalnızca şablonları işlenir. */
export interface PluginSet {
  readonly files: ReadonlyMap<string, string | Uint8Array<ArrayBuffer>>;
  /** Eklenti ayarlarının CSS değişkenleri; temanın stiline eklenir. */
  readonly css: string;
  /** Eklentilerin, sayfanın adı verilen yerine eklediği HTML. */
  slot(name: string, view: PageView): string;
  hasBlock(name: string): boolean;
  renderBlock(name: string, attributes: Readonly<Record<string, string>>): string;
}

export async function createPluginSet(
  plugins: readonly SitePackage[],
  settings: SiteSettings,
  findImage: ImageFinder,
): Promise<PluginSet> {
  const loaded = await Promise.all(
    plugins.map(async (pkg) => {
      const { files, basePath } = await mountPackage(pkg);
      const t = createTranslator(pkg, settings.language);
      const values = templateSettings(pkg.manifest, settings, findImage);
      const templates = {
        ...pkg.templates,
        ...under('slots', pkg.slots),
        ...under('blocks', pkg.blocks),
      };
      const liquid = createLiquid({ templates, settings, t, basePath });
      const render = (name: string, scope: object): string =>
        String(liquid.renderFileSync(name, { ...scope, site: settings, settings: values }));
      return { pkg, files, render };
    }),
  );
  const ownerOf = (block: string) => loaded.find(({ pkg }) => Object.hasOwn(pkg.blocks, block));

  return {
    files: new Map(loaded.flatMap(({ files }) => [...files])),
    css: plugins.map(({ manifest }) => settingsCss(manifest, settings)).join(''),
    slot: (name, view) =>
      loaded
        .filter(({ pkg }) => Object.hasOwn(pkg.slots, name))
        .map(({ render }) => render(`slots/${name}`, view).trim())
        .filter(Boolean)
        .join('\n'),
    hasBlock: (name) => ownerOf(name) !== undefined,
    renderBlock: (name, block) => ownerOf(name)?.render(`blocks/${name}`, { block }) ?? '',
  };
}

function under(folder: string, templates: Readonly<Record<string, string>>) {
  return Object.fromEntries(
    Object.entries(templates).map(([name, text]) => [`${folder}/${name}`, text]),
  );
}
