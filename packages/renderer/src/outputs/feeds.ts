import { postPath } from '@cfblog/core';
import { cdata, escapeXml } from '../html.ts';
import type { SiteModel } from '../site/site-model.ts';

const FEED_LENGTH = 20;
const XML_HEADER = '<?xml version="1.0" encoding="UTF-8"?>\n';

interface FeedEntry {
  readonly title: string;
  readonly url: string;
  readonly published: string;
  readonly updated: string;
  readonly author: string;
  readonly summary: string;
  readonly html: string;
  readonly categories: readonly string[];
}

function entries(model: SiteModel): readonly FeedEntry[] {
  const { baseUrl } = model.snapshot.settings;
  return model.posts.slice(0, FEED_LENGTH).map((post) => {
    const card = model.card(post);
    return {
      title: post.title,
      url: baseUrl + postPath(post),
      published: post.publishedAt,
      updated: post.updatedAt,
      author: card.author,
      summary: card.excerpt,
      // Besleme okuyucuları göreli adresleri çözemez.
      html: model
        .rendered(post)
        .html.replace(/(\s(?:src|href)=")\/(?!\/)/g, `$1${baseUrl}/`)
        // Beslemede renk modu yoktur; diyagramın yalnızca açık hali gösterilir.
        .replace(/<img[^>]*\sclass="only-dark"[^>]*>/g, ''),
      categories: card.terms.map((term) => term.name),
    };
  });
}

function lastUpdated(model: SiteModel): string {
  return model.posts.reduce(
    (latest, post) => (post.updatedAt > latest ? post.updatedAt : latest),
    '1970-01-01T00:00:00.000Z',
  );
}

export function rssFeed(model: SiteModel): string {
  const { settings } = model.snapshot;
  const items = entries(model).map(
    (entry) => `<item>
<title>${escapeXml(entry.title)}</title>
<link>${escapeXml(entry.url)}</link>
<guid isPermaLink="true">${escapeXml(entry.url)}</guid>
<pubDate>${new Date(entry.published).toUTCString()}</pubDate>
<dc:creator>${escapeXml(entry.author || settings.title)}</dc:creator>
${entry.categories.map((name) => `<category>${escapeXml(name)}</category>\n`).join('')}<description>${escapeXml(entry.summary)}</description>
<content:encoded>${cdata(entry.html)}</content:encoded>
</item>`,
  );
  return `${XML_HEADER}<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel>
<title>${escapeXml(settings.title)}</title>
<link>${escapeXml(settings.baseUrl)}/</link>
<description>${escapeXml(settings.description)}</description>
<language>${escapeXml(settings.language)}</language>
<lastBuildDate>${new Date(lastUpdated(model)).toUTCString()}</lastBuildDate>
<atom:link href="${escapeXml(settings.baseUrl)}/feed.xml" rel="self" type="application/rss+xml"/>
${items.join('\n')}
</channel>
</rss>
`;
}

export function atomFeed(model: SiteModel): string {
  const { settings } = model.snapshot;
  const items = entries(model).map(
    (entry) => `<entry>
<title>${escapeXml(entry.title)}</title>
<link href="${escapeXml(entry.url)}"/>
<id>${escapeXml(entry.url)}</id>
<published>${entry.published}</published>
<updated>${entry.updated}</updated>
<author><name>${escapeXml(entry.author || settings.title)}</name></author>
<summary>${escapeXml(entry.summary)}</summary>
<content type="html">${escapeXml(entry.html)}</content>
</entry>`,
  );
  return `${XML_HEADER}<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${escapeXml(settings.language)}">
<title>${escapeXml(settings.title)}</title>
<subtitle>${escapeXml(settings.description)}</subtitle>
<link href="${escapeXml(settings.baseUrl)}/"/>
<link rel="self" href="${escapeXml(settings.baseUrl)}/atom.xml"/>
<id>${escapeXml(settings.baseUrl)}/</id>
<updated>${lastUpdated(model)}</updated>
${items.join('\n')}
</feed>
`;
}
