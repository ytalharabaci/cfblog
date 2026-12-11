import { normalizeForSearch, postPath, seriesPath, termPath } from '@cfblog/core';
import { escapeXml } from '../html.ts';
import type { SiteModel } from '../site/site-model.ts';

/** Tüm yazıların tam metni indeksi megabaytlara çıkarır; arama için başı yeterlidir. */
const SEARCH_TEXT_LENGTH = 2000;

export function sitemap(model: SiteModel): string {
  const { baseUrl } = model.snapshot.settings;
  const newest = model.posts.map((post) => post.updatedAt).reduce((a, b) => (a > b ? a : b), '');
  const entries = [
    { path: '/', modified: newest },
    ...model.all.map((post) => ({ path: postPath(post), modified: post.updatedAt })),
    ...model.terms.map((term) => ({ path: termPath(term), modified: '' })),
    ...model.series.map(({ slug }) => ({ path: seriesPath(slug), modified: '' })),
  ];
  const urls = entries.map(({ path, modified }) => {
    const lastmod = modified ? `<lastmod>${modified}</lastmod>` : '';
    return `<url><loc>${escapeXml(baseUrl + path)}</loc>${lastmod}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;
}

export function robots(model: SiteModel): string {
  return `User-agent: *
Disallow: /admin/
Disallow: /api/

Sitemap: ${model.snapshot.settings.baseUrl}/sitemap.xml
`;
}

export function llms(model: SiteModel): string {
  const { title, description, baseUrl } = model.snapshot.settings;
  const line = (value: string) => value.replace(/\s+/g, ' ').trim();
  const links = model.all.map(
    (post) => `- [${line(post.title)}](${baseUrl}${postPath(post)}): ${line(model.excerpt(post))}`,
  );
  return `# ${line(title)}\n\n${description ? `> ${line(description)}\n\n` : ''}${links.join('\n')}\n`;
}

export function searchIndex(model: SiteModel): string {
  const documents = model.all.map((post) => ({
    url: postPath(post),
    title: post.title,
    excerpt: model.excerpt(post),
    terms: model.termViews(post).map((term) => term.name),
    text: normalizeForSearch(model.rendered(post).plainText).slice(0, SEARCH_TEXT_LENGTH),
  }));
  return JSON.stringify({ version: 1, documents });
}
