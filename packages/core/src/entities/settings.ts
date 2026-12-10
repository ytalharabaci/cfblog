import { z } from 'zod';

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

const languageSchema = z
  .string()
  .min(2)
  .refine((tag) => doesNotThrow(() => Intl.getCanonicalLocales(tag)), 'Geçersiz dil kodu.');

/** `javascript:` gibi şemalar menüye giremesin diye yalnızca site içi yol veya http(s) kabul edilir. */
const menuUrlSchema = z.string().regex(/^(?:\/(?![/\\])|#|https?:\/\/)/i, 'Geçersiz bağlantı.');

export const menuItemSchema = z.object({ label: z.string().min(1), url: menuUrlSchema });

export const siteSettingsSchema = z.object({
  title: z.string().min(1).default('cfblog'),
  description: z.string().default(''),
  /** Blog sahibinin yazılarda, beslemelerde ve SEO verisinde görünen adı. */
  authorName: z.string().default(''),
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
  language: languageSchema.default('tr'),
  timeZone: timeZoneSchema.default('Europe/Istanbul'),
  postsPerPage: z.number().int().min(1).max(50).default(10),
  menus: z.record(z.string(), z.array(menuItemSchema)).default({}),
});

export type MenuItem = z.infer<typeof menuItemSchema>;
export type SiteSettings = z.infer<typeof siteSettingsSchema>;
