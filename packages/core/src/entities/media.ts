import { z } from 'zod';

/** Tarayıcının ürettiği görsel genişlikleri. Küçük görseller büyütülmez. */
export const MEDIA_WIDTHS = [480, 960, 1600] as const;
export const MEDIA_MIME = 'image/webp';
export const MAX_MEDIA_BYTES = 10 * 1024 * 1024;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const BASE_KEY = `media/\\d{4}/(?:0[1-9]|1[0-2])/${UUID}`;
const MEDIA_BASE_KEY = new RegExp(`^${BASE_KEY}$`);
const MEDIA_FILE_KEY = new RegExp(`^${BASE_KEY}-[1-9]\\d{0,3}\\.(webp|jpg|png)$`);
const MIME_BY_EXTENSION = { webp: MEDIA_MIME, jpg: 'image/jpeg', png: 'image/png' } as const;

/** WebP'yi her yerde göstermeyen sosyal ağlar ve tarayıcı sekmeleri için ek kopyanın türü. */
export const mediaFallbackSchema = z.enum(['jpg', 'png']);
export type MediaFallback = z.infer<typeof mediaFallbackSchema>;

/** R2'ye yalnızca bu kalıptaki yollar yazılabilir; yol geçişi (`..`) mümkün değildir. */
export function isMediaFileKey(key: string): boolean {
  return MEDIA_FILE_KEY.test(key);
}

/** Geçersiz yolda `null`. */
export function mediaFileMime(key: string): string | null {
  const extension = MEDIA_FILE_KEY.exec(key)?.[1] as keyof typeof MIME_BY_EXTENSION | undefined;
  return extension ? MIME_BY_EXTENSION[extension] : null;
}

const dimension = z.number().int().min(1).max(9999);
export const mediaVariantSchema = z.object({ width: dimension, height: dimension });

export const mediaSchema = z.object({
  id: z.string().min(1),
  baseKey: z.string().regex(MEDIA_BASE_KEY, 'Geçersiz görsel yolu.'),
  mime: z.literal(MEDIA_MIME),
  width: dimension,
  height: dimension,
  /** Dardan genişe. */
  variants: z
    .array(mediaVariantSchema)
    .min(1)
    .max(MEDIA_WIDTHS.length)
    .transform((variants) => variants.toSorted((a, b) => a.width - b.width)),
  alt: z.string().max(1000),
  /** En geniş boyun WebP olmayan kopyası, yoksa `null`. */
  fallback: mediaFallbackSchema.nullable().default(null),
  createdAt: z.string(),
});
export const createMediaInputSchema = mediaSchema.pick({
  baseKey: true,
  variants: true,
  alt: true,
  fallback: true,
});

export type Media = z.infer<typeof mediaSchema>;
export type MediaVariant = z.infer<typeof mediaVariantSchema>;
export type CreateMediaInput = z.input<typeof createMediaInputSchema>;

export function mediaFileKey(
  baseKey: string,
  width: number,
  extension: 'webp' | MediaFallback = 'webp',
): string {
  return `${baseKey}-${width}.${extension}`;
}

export function mediaFallbackKey(media: Pick<Media, 'baseKey' | 'width' | 'fallback'>) {
  return media.fallback && mediaFileKey(media.baseKey, media.width, media.fallback);
}

/** Görselin depodaki bütün dosyaları. */
export function mediaFileKeys(
  media: Pick<Media, 'baseKey' | 'width' | 'fallback' | 'variants'>,
): readonly string[] {
  const fallback = mediaFallbackKey(media);
  return [
    ...media.variants.map(({ width }) => mediaFileKey(media.baseKey, width)),
    ...(fallback ? [fallback] : []),
  ];
}

/** Yazı içinde görsel adresi: alan adı değişse de bozulmaz. */
export const MEDIA_SCHEME = 'media:';

export function mediaIdFromHref(href: string): string | null {
  return href.startsWith(MEDIA_SCHEME) ? href.slice(MEDIA_SCHEME.length) : null;
}
