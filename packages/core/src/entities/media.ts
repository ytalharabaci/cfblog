import { z } from 'zod';

/** Tarayıcının ürettiği görsel genişlikleri. Küçük görseller büyütülmez. */
export const MEDIA_WIDTHS = [480, 960, 1600] as const;
export const MEDIA_MIME = 'image/webp';
export const MAX_MEDIA_BYTES = 10 * 1024 * 1024;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const BASE_KEY = `media/\\d{4}/(?:0[1-9]|1[0-2])/${UUID}`;
const MEDIA_BASE_KEY = new RegExp(`^${BASE_KEY}$`);
const MEDIA_FILE_KEY = new RegExp(`^${BASE_KEY}-[1-9]\\d{0,3}\\.webp$`);

/** R2'ye yalnızca bu kalıptaki yollar yazılabilir; yol geçişi (`..`) mümkün değildir. */
export function isMediaFileKey(key: string): boolean {
  return MEDIA_FILE_KEY.test(key);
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
  createdAt: z.string(),
});
export const createMediaInputSchema = mediaSchema.pick({
  baseKey: true,
  variants: true,
  alt: true,
});

export type Media = z.infer<typeof mediaSchema>;
export type MediaVariant = z.infer<typeof mediaVariantSchema>;
export type CreateMediaInput = z.infer<typeof createMediaInputSchema>;

export function mediaFileKey(baseKey: string, width: number): string {
  return `${baseKey}-${width}.webp`;
}

/** Yazı içinde görsel adresi: alan adı değişse de bozulmaz. */
export const MEDIA_SCHEME = 'media:';

export function mediaIdFromHref(href: string): string | null {
  return href.startsWith(MEDIA_SCHEME) ? href.slice(MEDIA_SCHEME.length) : null;
}
