import { type Post, postPath, type SiteFiles } from '@cfblog/core';
import { createMarkdownRenderer } from '../markdown/render-markdown.ts';
import type { HtmlSanitizer, RenderBlock, RenderedMarkdown } from '../markdown/types.ts';
import { llms, robots, searchIndex, sitemap } from '../outputs/discovery.ts';
import { headersFile, redirectsFile } from '../outputs/edge-config.ts';
import { atomFeed, rssFeed } from '../outputs/feeds.ts';
import type { Registry } from '../registry.ts';
import { createDefaultTags } from '../tags/default-tags.ts';
import type { TemplateTag } from '../tags/template-tag.ts';
import { createThemeEngine } from '../theme/theme-engine.ts';
import { settingsCss, templateSettings } from '../theme/package-settings.ts';
import type { PluginSet } from '../theme/plugin-set.ts';
import {
  createTranslator,
  mountPackage,
  type SitePackage,
  stylesOf,
} from '../theme/theme-package.ts';
import { createImageFinder, createMediaResolver } from './media-resolver.ts';
import { ContentError } from './content-error.ts';
import { type CoreSources, placeCoreFiles } from './core-file.ts';
import { buildNavigation } from './navigation.ts';
import { pathToFile, planPages } from './page-plan.ts';
import { SiteModel } from './site-model.ts';
import { publishedPosts, type SiteSnapshot } from './snapshot.ts';

export interface BuildOptions {
  readonly theme: SitePackage;
  readonly plugins?: PluginSet;
  readonly sanitizer: HtmlSanitizer;
  readonly now: Date;
  readonly blocks?: Registry<RenderBlock>;
  readonly tags?: Registry<TemplateTag>;
  readonly core?: CoreSources;
  readonly onProgress?: (done: number, total: number) => void;
  /** Her grup arasında beklenir; tarayıcıda arayüzün donmaması için kullanılır. */
  readonly pause?: () => Promise<void>;
}

export interface BuiltSite {
  readonly files: SiteFiles;
  /** Cloudflare'in dosya olarak değil, yapılandırma olarak aldığı kurallar. */
  readonly headers: string;
  readonly redirects: string;
}

const BATCH_SIZE = 20;

export async function buildSite(snapshot: SiteSnapshot, options: BuildOptions): Promise<BuiltSite> {
  // İlerleme çubuğu önce yazıları, sonra sayfaları sayar.
  const { model, engine, t, coreFiles, packageFiles } = await prepare(snapshot, options);
  const files = new Map<string, string | Uint8Array<ArrayBuffer>>([...packageFiles, ...coreFiles]);

  const pages = planPages(model, t);
  await inBatches(pages, options, async (page) => {
    files.set(page.file, await engine.render(page.view()));
  });

  files.set('feed.xml', rssFeed(model));
  files.set('atom.xml', atomFeed(model));
  files.set('sitemap.xml', sitemap(model));
  files.set('robots.txt', robots(model));
  files.set('llms.txt', llms(model));
  files.set('search-index.json', searchIndex(model));
  const headers = await headersFile(snapshot.settings, files.keys());
  return { files, headers, redirects: redirectsFile(model) };
}

export interface RenderedPage {
  readonly html: string;
  /** Sayfanın kullandığı çekirdek dosyaları. */
  readonly files: ReadonlyMap<string, string>;
  /** Sayfanın tüm stilleri. */
  readonly styles: string;
}

/** Tek bir yazının sayfası. Önizleme için yalnızca o yazı işlenir. */
export async function renderPostPage(
  snapshot: SiteSnapshot,
  post: Post,
  options: BuildOptions,
): Promise<RenderedPage> {
  const only = { ...snapshot, posts: [post] };
  const { model, engine, t, coreFiles, packageFiles } = await prepare(only, options);
  const path = postPath(post);
  const page = planPages(model, t).find(({ file }) => file === pathToFile(path));
  if (!page) throw new Error('Yalnızca yayınlanmış görünen bir yazı önizlenebilir.');
  const styles = stylesOf(new Map([...packageFiles, ...coreFiles]));
  return { html: await engine.render(page.view()), files: coreFiles, styles };
}

async function prepare(snapshot: SiteSnapshot, options: BuildOptions) {
  const { plugins = null } = options;
  const { manifest } = options.theme;
  const { settings } = snapshot;
  const t = createTranslator(options.theme, settings.language);
  const renderMarkdown = createMarkdownRenderer({
    sanitizer: options.sanitizer,
    tableLabel: t('table'),
    resolveMedia: createMediaResolver(snapshot),
    ...(options.blocks && { blocks: options.blocks }),
  });
  const coreFiles = new Map<string, string>();
  const rendered = new Map<string, RenderedMarkdown>();
  await inBatches(publishedPosts(snapshot, options.now), options, async (post) => {
    const result = await withTitle(post.title, () => renderMarkdown(post.contentMd));
    rendered.set(post.id, result);
    for (const [file, content] of result.files) coreFiles.set(file, content);
  });

  const placed = options.core ? await placeCoreFiles(options.core) : null;
  for (const [file, content] of placed?.files ?? []) coreFiles.set(file, content);
  const model = new SiteModel(snapshot, options.now, rendered);
  const css = settingsCss(manifest, settings) + (plugins?.css ?? '');
  const findImage = createImageFinder(snapshot);
  const theme = await mountPackage(options.theme, css);
  return {
    t,
    coreFiles,
    packageFiles: new Map([...theme.files, ...(plugins?.files ?? [])]),
    model,
    engine: createThemeEngine({
      theme,
      settings,
      themeSettings: templateSettings(manifest, settings, findImage),
      navigation: buildNavigation(model),
      images: {
        share: findImage(settings.shareImageId),
        icon: findImage(settings.iconMediaId),
        author: findImage(settings.authorImageId),
      },
      tags: options.tags ?? createDefaultTags(),
      plugins,
      core: placed?.urls ?? null,
      t,
    }),
  };
}

/** Hatayı hangi yazının düzeltileceğini söyleyecek şekilde tamamlar. */
async function withTitle<T>(title: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof ContentError)) throw error;
    throw new ContentError(`"${title}": ${error.message}`, { cause: error });
  }
}

async function inBatches<T>(
  items: readonly T[],
  { pause, onProgress }: BuildOptions,
  run: (item: T) => Promise<void>,
): Promise<void> {
  for (const [index, item] of items.entries()) {
    if (index > 0 && index % BATCH_SIZE === 0) await pause?.();
    await run(item);
    onProgress?.(index + 1, items.length);
  }
}
