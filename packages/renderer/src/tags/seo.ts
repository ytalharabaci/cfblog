import { escapeHtml, jsonForScript } from '../html.ts';
import type { PageContext } from '../site/page-view.ts';
import type { TemplateTag } from './template-tag.ts';

export const seoTag: TemplateTag = {
  name: 'seo',
  render({ view, settings }) {
    const url = settings.baseUrl + view.path;
    const title =
      view.page_title === settings.title
        ? settings.title
        : `${view.page_title} · ${settings.title}`;
    const isArticle = view.template === 'post';

    const lines = [
      `<title>${escapeHtml(title)}</title>`,
      meta('name', 'description', view.description),
      view.noindex
        ? meta('name', 'robots', 'noindex')
        : `<link rel="canonical" href="${escapeHtml(url)}">`,
      meta('property', 'og:type', isArticle ? 'article' : 'website'),
      meta('property', 'og:site_name', settings.title),
      meta('property', 'og:title', view.page_title),
      meta('property', 'og:description', view.description),
      meta('property', 'og:url', url),
      meta('property', 'og:locale', settings.language.replace('-', '_')),
      ...(isArticle
        ? [
            meta('property', 'article:published_time', view.post?.published_at ?? ''),
            meta('property', 'article:modified_time', view.post?.updated_at ?? ''),
          ]
        : []),
      meta('property', 'og:image', view.post?.cover?.src ?? ''),
      meta('name', 'twitter:card', view.post?.cover ? 'summary_large_image' : 'summary'),
      ...structuredData(view, settings, url).map(
        (data) => `<script type="application/ld+json">${jsonForScript(data)}</script>`,
      ),
    ];
    return lines.filter(Boolean).join('\n');
  },
};

function meta(attribute: 'name' | 'property', key: string, content: string): string {
  return content ? `<meta ${attribute}="${key}" content="${escapeHtml(content)}">` : '';
}

function structuredData(
  view: PageContext['view'],
  settings: PageContext['settings'],
  url: string,
): readonly object[] {
  const context = 'https://schema.org';
  const site = { '@type': 'WebSite', name: settings.title, url: `${settings.baseUrl}/` };

  if (view.path === '/') return [{ '@context': context, ...site, inLanguage: settings.language }];
  if (view.template !== 'post' || !view.post) return [];

  const { post } = view;
  const category = post.terms.find((term) => term.taxonomy === 'category');
  const crumbs = [
    { name: settings.title, item: `${settings.baseUrl}/` },
    ...(category ? [{ name: category.name, item: settings.baseUrl + category.url }] : []),
    { name: post.title, item: url },
  ];
  return [
    {
      '@context': context,
      '@type': 'BlogPosting',
      headline: post.title,
      description: view.description,
      url,
      mainEntityOfPage: url,
      ...(post.cover && { image: post.cover.src }),
      inLanguage: settings.language,
      datePublished: post.published_at,
      dateModified: post.updated_at,
      author: { '@type': 'Person', name: post.author || settings.title },
      isPartOf: site,
    },
    {
      '@context': context,
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((crumb, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        ...crumb,
      })),
    },
  ];
}
