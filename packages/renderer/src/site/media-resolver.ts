import { mediaFileKey } from '@cfblog/core';
import type { MediaResolver } from '../markdown/types.ts';
import { ContentError } from './content-error.ts';
import type { SiteSnapshot } from './snapshot.ts';

export function createMediaResolver({ media, settings }: SiteSnapshot): MediaResolver {
  const byId = new Map(media.map((item) => [item.id, item]));
  return (id) => {
    const item = byId.get(id);
    if (!item) throw new ContentError('yazıdaki bir görsel medya kitaplığında yok.');
    if (!settings.mediaBaseUrl) {
      throw new ContentError('görselli yazı için ayarlardan görsel adresini girin.');
    }
    const url = (width: number) => `${settings.mediaBaseUrl}/${mediaFileKey(item.baseKey, width)}`;
    return {
      src: url(item.width),
      srcset: item.variants.map(({ width }) => `${url(width)} ${width}w`).join(', '),
      width: item.width,
      height: item.height,
    };
  };
}
