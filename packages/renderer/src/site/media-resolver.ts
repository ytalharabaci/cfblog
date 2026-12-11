import { type Media, mediaFallbackKey, mediaFileKey } from '@cfblog/core';
import type { MediaResolver, ResolvedMedia } from '../markdown/types.ts';
import { ContentError } from './content-error.ts';
import type { SiteSnapshot } from './snapshot.ts';

type MediaSource = Pick<SiteSnapshot, 'media' | 'settings'>;

export function createMediaResolver({ media, settings }: MediaSource): MediaResolver {
  const byId = new Map(media.map((item) => [item.id, item]));
  return (id) => {
    const item = byId.get(id);
    if (!item) throw new ContentError('yazıdaki bir görsel medya kitaplığında yok.');
    if (!settings.mediaBaseUrl) {
      throw new ContentError('görselli yazı için ayarlardan görsel adresini girin.');
    }
    return resolve(item, settings.mediaBaseUrl);
  };
}

/** Kapak ve tema görselleri; bulunamazsa sayfa görselsiz yayınlanır. */
export type ImageFinder = (id: string | null) => ImageView | null;

export interface ImageView extends ResolvedMedia {
  readonly alt: string;
  /** Sosyal ağlara ve tarayıcı sekmesine verilen adres; varsa WebP olmayan kopya. */
  readonly share_src: string;
}

export function createImageFinder({ media, settings }: MediaSource): ImageFinder {
  const byId = new Map(media.map((item) => [item.id, item]));
  return (id) => {
    const item = id === null ? undefined : byId.get(id);
    if (!item || !settings.mediaBaseUrl) return null;
    const image = resolve(item, settings.mediaBaseUrl);
    const fallback = mediaFallbackKey(item);
    return {
      ...image,
      alt: item.alt,
      share_src: fallback ? `${settings.mediaBaseUrl}/${fallback}` : image.src,
    };
  };
}

function resolve(item: Media, baseUrl: string): ResolvedMedia {
  const url = (width: number) => `${baseUrl}/${mediaFileKey(item.baseKey, width)}`;
  return {
    src: url(item.width),
    srcset: item.variants.map(({ width }) => `${url(width)} ${width}w`).join(', '),
    width: item.width,
    height: item.height,
  };
}
