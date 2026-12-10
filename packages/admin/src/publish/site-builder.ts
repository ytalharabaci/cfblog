import type { Post, SiteData } from '@cfblog/core';
import type { BuildOptions, BuiltSite, SiteSnapshot } from '@cfblog/renderer';
import type { AdminApi } from '../api/admin-api.ts';

/** Derleyici, bloklar ve temizleyici yalnızca gerektiğinde indirilir. */
async function loadBuilder() {
  const [
    renderer,
    { createBlocks },
    { createShikiHighlighter },
    { blockStyles },
    { islandBundle },
    { bundledTheme },
    { domPurifySanitizer },
    { drawDiagram },
  ] = await Promise.all([
    import('@cfblog/renderer'),
    import('@cfblog/blocks'),
    import('@cfblog/blocks/highlighter'),
    import('@cfblog/blocks/bundled'),
    import('@cfblog/islands/bundled'),
    import('@cfblog/themes/bundled'),
    import('./sanitizer.ts'),
    import('./diagrams.ts'),
  ]);
  highlight ??= createShikiHighlighter();
  const blockDeps = { highlight, drawDiagram };
  const options = (language: string): BuildOptions => ({
    theme: bundledTheme(),
    sanitizer: domPurifySanitizer,
    blocks: createBlocks({ language, ...blockDeps }),
    core: { blockStyles, ...islandBundle },
    now: new Date(),
  });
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
  const { renderer, options } = await loadBuilder();
  const posts = snapshot.posts.map((post) =>
    post.status === 'scheduled' ? { ...post, status: 'published' as const } : post,
  );
  return renderer.buildSite(
    { ...snapshot, posts },
    {
      ...options(snapshot.settings.language),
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
  const { renderer, options } = await loadBuilder();
  const now = new Date();
  const published = {
    ...post,
    status: 'published' as const,
    publishedAt:
      post.publishedAt !== null && post.publishedAt < now.toISOString()
        ? post.publishedAt
        : now.toISOString(),
  };
  const settings = { ...options(data.settings.language), now };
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
  const css = [...settings.theme.assets, ...page.files]
    .filter(([name]) => name.endsWith('.css'))
    .map(([, content]) => (typeof content === 'string' ? content : ''))
    .join('\n');
  return html.replace('</head>', () => `<style>${css}</style></head>`);
}
