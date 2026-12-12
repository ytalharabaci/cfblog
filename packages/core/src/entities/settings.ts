import { z } from 'zod';
import {
  DEFAULT_THEME,
  packageNameSchema,
  packageRefSchema,
  packageValuesSchema,
} from './package.ts';

function doesNotThrow(check: () => unknown): boolean {
  try {
    check();
    return true;
  } catch {
    return false;
  }
}

const timeZoneSchema = z
  .string()
  .refine(
    (timeZone) => doesNotThrow(() => new Intl.DateTimeFormat('en', { timeZone })),
    'Geçersiz saat dilimi.',
  );

/** `javascript:` gibi şemalar menüye giremesin diye yalnızca site içi yol veya http(s) kabul edilir. */
const menuUrlSchema = z.string().regex(/^(?:\/(?![/\\])|#|https?:\/\/)/i, 'Geçersiz bağlantı.');

export const menuItemSchema = z.object({ label: z.string().min(1), url: menuUrlSchema });

/** Boşsa görsel seçilmemiştir. */
const mediaIdSchema = z.string().max(100).default('');

export const siteSettingsSchema = z.object({
  title: z.string().min(1).default('cfblog'),
  description: z.string().default(''),
  /** Blog sahibinin yazılarda, beslemelerde ve SEO verisinde görünen adı. */
  authorName: z.string().default(''),
  /** Yazıların sonundaki yazar kutusu. Tanıtım ve bağlantılar boşsa kutu görünmez. */
  authorBio: z.string().max(500).default(''),
  authorImageId: mediaIdSchema,
  socialLinks: z.array(menuItemSchema).max(12).default([]),
  /** Kapağı olmayan sayfalar paylaşılınca görünen görsel. */
  shareImageId: mediaIdSchema,
  /** Tarayıcı sekmesindeki simge. */
  iconMediaId: mediaIdSchema,
  /** Ana sayfada en başta duran yazı. */
  featuredPostId: z.string().max(100).default(''),
  /** Ana akıştan ayrılan kategori kimlikleri. Kendi kategori sayfalarında listelenir. */
  hiddenHomeCategoryIds: z.array(z.string().min(1).max(100)).max(50).default([]),
  /** Yalnızca köken, örn. `https://ornek.com`. */
  baseUrl: z
    .url({ protocol: /^https?$/ })
    .transform((value) => new URL(value).origin)
    .default('http://localhost:4173'),
  /** Görsellerin sunulduğu köken, örn. `https://media.ornek.com`. */
  mediaBaseUrl: z
    .url({ protocol: /^https?$/ })
    .transform((value) => new URL(value).origin)
    .or(z.literal(''))
    .default(''),
  /** Site yalnızca Türkçedir; önceden seçilmiş başka bir dil yok sayılır. */
  language: z.literal('tr').catch('tr').default('tr'),
  timeZone: timeZoneSchema.default('Europe/Istanbul'),
  postsPerPage: z.number().int().min(1).max(50).default(10),
  commentsEnabled: z.boolean().default(true),
  likesEnabled: z.boolean().default(true),
  /** Bundan eski yazılar yoruma kapanır; 0 ise hiç kapanmaz. */
  commentsCloseAfterDays: z.number().int().min(0).max(3650).default(0),
  /** Bunları içeren yorumlar doğrudan istenmeyen sayılır. */
  blockedWords: z.array(z.string().trim().min(1).max(100)).max(500).default([]),
  /** Boşsa yorum ve beğeni kapalıdır. Gizli anahtar değildir, sayfada görünür. */
  turnstileSiteKey: z
    .string()
    .regex(/^[\w-]{0,100}$/)
    .default(''),
  theme: packageRefSchema.default({ name: DEFAULT_THEME, version: null }),
  /** Açık eklentiler. */
  plugins: z.array(packageRefSchema).max(50).default([]),
  /** Tema ve eklentilerin ayarları; anahtar paketin adıdır. */
  packageSettings: z.record(packageNameSchema, packageValuesSchema).default({}),
  menus: z.record(z.string(), z.array(menuItemSchema)).default({}),
});

export type MenuItem = z.infer<typeof menuItemSchema>;
export type SiteSettings = z.infer<typeof siteSettingsSchema>;
