import type { Post, SiteData } from '@cfblog/core';
import type { BuildOptions, BuiltSite, SiteSnapshot } from '@cfblog/renderer';
import { loadActivePackages } from '../packages/package-loader.ts';
import type { AdminApi } from '../api/admin-api.ts';

/** Derleyici, bloklar ve temizleyici yalnızca gerektiğinde indirilir. */
export function loadBuilderModules() {
  return Promise.all([
    import('@cfblog/renderer'),
    import('@cfblog/blocks'),
    import('@cfblog/blocks/highlighter'),
    import('@cfblog/blocks/bundled'),
    import('@cfblog/islands/bundled'),
    import('./sanitizer.ts'),
    import('./diagrams.ts'),
  ]);
}

async function loadBuilder(data: SiteData) {
  const [
    [
      renderer,
      { createBlocks },
      { createShikiHighlighter },
      { blockStyles },
      { islandBundle },
      { domPurifySanitizer },
      { drawDiagram },
    ],
    packages,
  ] = await Promise.all([loadBuilderModules(), loadActivePackages(data.settings)]);
  highlight ??= createShikiHighlighter();
  const { settings } = data;
  const findImage = renderer.createImageFinder(data);
  const plugins = await renderer.createPluginSet(packages.plugins, settings, findImage);
  const { language } = settings;
  const options: BuildOptions = {
    theme: packages.theme,
    plugins,
    sanitizer: domPurifySanitizer,
    blocks: createBlocks({ language, highlight, drawDiagram, plugins }),
    core: { blockStyles, ...islandBundle },
    now: new Date(),
  };
  return { renderer, options };
}

/** Renklendirilen kod oturum boyunca saklanır. */
let highlight: ReturnType<
  typeof import('@cfblog/blocks/highlighter').createShikiHighlighter
> | null = null;

export async function loadSnapshot(
  api: AdminApi,
  { withScheduled }: { readonly withScheduled: boolean },
): Promise<SiteSnapshot> {
  const [data, posts, comments] = await Promise.all([
    api.siteData(),
    api.publishedPosts(withScheduled),
    api.approvedComments(),
  ]);
  return { ...data, posts, comments };
}

/** Site, o andaki haliyle: tarihi gelmiş zamanlanmış yazılar da yayında sayılır. */
export async function buildWholeSite(
  snapshot: SiteSnapshot,
  now: Date,
  onProgress: (done: number, total: number) => void,
): Promise<BuiltSite> {
  const { renderer, options } = await loadBuilder(snapshot);
  const posts = snapshot.posts.map((post) =>
    post.status === 'scheduled' ? { ...post, status: 'published' as const } : post,
  );
  return renderer.buildSite(
    { ...snapshot, posts },
    {
      ...options,
      now,
      onProgress,
      pause: () => new Promise((resolve) => setTimeout(resolve)),
    },
  );
}

/**
 * Yazının yayında görüneceği hali. Stiller ve diyagramlar sayfaya gömülür, çünkü çerçeve
 * dosya yükleyemez.
 */
export async function buildPreview(data: SiteData, post: Post): Promise<string> {
  const { renderer, options } = await loadBuilder(data);
  const now = new Date();
  const published = {
    ...post,
    status: 'published' as const,
    publishedAt:
      post.publishedAt !== null && post.publishedAt < now.toISOString()
        ? post.publishedAt
        : now.toISOString(),
  };
  const settings = { ...options, now };
  const page = await renderer.renderPostPage(
    { ...data, posts: [], comments: [] },
    published,
    settings,
  );
  let { html } = page;
  for (const [file, content] of page.files) {
    if (!file.endsWith('.svg')) continue;
    html = html.replaceAll(`/${file}`, `data:image/svg+xml,${encodeURIComponent(content)}`);
  }
  return html.replace('</head>', () => `<style>${page.styles}</style></head>`);
}
