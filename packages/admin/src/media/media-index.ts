import { type Media, mediaIdFromHref } from '@cfblog/core';
import { mediaPreviewUrl } from '../api/admin-api.ts';

/** Editörün `media:<kimlik>` adreslerini gösterebilmesi için görsel listesi. */
export class MediaIndex {
  readonly #byId: Map<string, Media>;

  constructor(media: readonly Media[]) {
    this.#byId = new Map(media.map((item) => [item.id, item]));
  }

  get(id: string | null): Media | null {
    return id === null ? null : (this.#byId.get(id) ?? null);
  }

  add(media: Media): void {
    this.#byId.set(media.id, media);
  }

  readonly resolve = (src: string): string => {
    const id = mediaIdFromHref(src);
    if (id === null) return src;
    const media = this.#byId.get(id);
    return media ? mediaPreviewUrl(media, 960) : '';
  };
}
