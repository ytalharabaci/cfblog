import { lineStart, oneLine } from './container.ts';
import type { BlockSyntax } from './types.ts';

export type EmbedTarget =
  | { readonly provider: 'youtube' | 'vimeo'; readonly id: string }
  /** Gömülmesine izin verilmeyen adres; yalnızca bağlantı olarak gösterilir. */
  | { readonly provider: 'link'; readonly url: string };

export interface EmbedToken {
  readonly type: 'embed';
  readonly raw: string;
  readonly target: EmbedTarget;
  readonly title: string;
  readonly plainText: string;
}

export const embedSyntax: BlockSyntax<EmbedToken> = {
  name: 'embed',
  level: 'block',
  start: lineStart('::(?:youtube|embed)\\{'),
  tokenize(source) {
    const match = /^::(youtube|embed)\{([^\n]*)\}[ \t]*(?:\n|$)/.exec(source);
    if (!match) return undefined;
    const attributes = parseAttributes(match[2] ?? '');
    const target =
      match[1] === 'youtube'
        ? youtubeTarget(attributes['id'] ?? '')
        : parseEmbedUrl(attributes['url'] ?? '');
    if (!target) return undefined;
    const title = attributes['title'] ?? '';
    return { type: 'embed', raw: match[0], target, title, plainText: title };
  },
};

function youtubeTarget(id: string): EmbedTarget | null {
  return /^[\w-]{11}$/.test(id) ? { provider: 'youtube', id } : null;
}

/** Adresten gömülecek videoyu bulur. `http(s)` olmayan adres kabul edilmez. */
export function parseEmbedUrl(value: string): EmbedTarget | null {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  if (!/^https?:$/.test(url.protocol)) return null;
  const host = url.hostname.replace(/^(?:www|m)\./, '');
  if (host === 'youtu.be') return youtubeTarget(url.pathname.slice(1)) ?? linkTo(url);
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const inPath = /^\/(?:embed|shorts|live)\/([^/]+)/.exec(url.pathname)?.[1];
    return youtubeTarget(inPath ?? url.searchParams.get('v') ?? '') ?? linkTo(url);
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = /^\/(?:video\/)?(\d{1,12})$/.exec(url.pathname)?.[1];
    if (id !== undefined) return { provider: 'vimeo', id };
  }
  return linkTo(url);
}

function linkTo(url: URL): EmbedTarget {
  return { provider: 'link', url: url.href };
}

/** Ziyaretçinin tıklayınca gideceği adres. */
export function embedHref(target: EmbedTarget): string {
  switch (target.provider) {
    case 'youtube':
      return `https://www.youtube.com/watch?v=${target.id}`;
    case 'vimeo':
      return `https://vimeo.com/${target.id}`;
    case 'link':
      return target.url;
  }
}

export function embedThumbnail(target: EmbedTarget): string | null {
  return target.provider === 'youtube' ? `https://i.ytimg.com/vi/${target.id}/hqdefault.jpg` : null;
}

export function writeEmbed(target: EmbedTarget, title: string): string {
  // Değer tırnak içindedir; tırnak orada yazılamaz.
  const safeTitle = oneLine(title).replaceAll('"', "'");
  const titlePart = safeTitle ? ` title="${safeTitle}"` : '';
  if (target.provider === 'youtube') return `::youtube{id=${target.id}${titlePart}}`;
  return `::embed{url="${embedHref(target)}"${titlePart}}`;
}

/** `ad=değer ad="boşluklu değer"` */
function parseAttributes(source: string): Readonly<Record<string, string>> {
  const attributes: Record<string, string> = {};
  for (const match of source.matchAll(/([a-z]+)=(?:"([^"]*)"|([^\s"]+))/g)) {
    const name = match[1];
    if (name !== undefined) attributes[name] ??= match[2] ?? match[3] ?? '';
  }
  return attributes;
}
