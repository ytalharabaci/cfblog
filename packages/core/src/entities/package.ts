import { z } from 'zod';

/** Paketlerin `engine` alanı bununla karşılaştırılır. */
export const CORE_VERSION = '0.1.11';

/** Panelle birlikte gelir; aynı adla paket yüklenemez. */
export const BUILT_IN_THEMES = ['minimal', 'dergi', 'dokumantasyon', 'vitrin'] as const;
export const DEFAULT_THEME = 'minimal';

export const MAX_PACKAGE_BYTES = 10 * 1024 * 1024;

export const packageNameSchema = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/);
export const packageVersionSchema = z
  .string()
  .max(40)
  .regex(/^\d+\.\d+\.\d+(?:-[\w.]+)?$/);

/** `version` yalnızca dahili temalarda `null` olur. */
export const packageRefSchema = z.object({
  name: packageNameSchema,
  version: packageVersionSchema.nullable(),
});
export type PackageRef = z.infer<typeof packageRefSchema>;

const label = z.string().min(1).max(100);
const base = { label, hint: z.string().max(300).optional() };
const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);
// CSS değişkenine yazılır; `;` veya `}` ile dışarı taşamamalı.
const optionSchema = z.object({ value: z.string().regex(/^[\w.-]{1,50}$/), label });

export const packageSettingSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('color'), default: colorSchema }),
  z
    .object({
      ...base,
      type: z.literal('select'),
      options: z.array(optionSchema).min(1).max(50),
      default: z.string(),
    })
    .refine((setting) => setting.options.some(({ value }) => value === setting.default)),
  z.object({ ...base, type: z.literal('toggle'), default: z.boolean() }),
  z
    .object({
      ...base,
      type: z.literal('range'),
      min: z.number(),
      max: z.number(),
      step: z.number().positive().default(1),
      unit: z.enum(['', 'px', 'rem', 'em', 'ch', '%']).default(''),
      default: z.number(),
    })
    .refine((range) => range.min <= range.default && range.default <= range.max),
  z.object({ ...base, type: z.literal('image') }),
  z.object({ ...base, type: z.literal('text'), default: z.string().max(1000).default('') }),
]);
export type PackageSetting = z.infer<typeof packageSettingSchema>;

const identifier = z.string().regex(/^[a-z][a-z0-9_]{0,40}$/);
/** `::ad{…}` yazımındaki ad. Dahili bloklarla çakışamaz. */
export const pluginBlockNameSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,40}$/)
  .refine((name) => !['youtube', 'embed'].includes(name));

export const packageManifestSchema = z.object({
  name: packageNameSchema,
  version: packageVersionSchema,
  type: z.enum(['theme', 'plugin']),
  title: z.string().max(100).default(''),
  description: z.string().max(500).default(''),
  author: z.string().max(100).default(''),
  engine: z.string().max(40),
  settings: z.record(identifier, packageSettingSchema).default({}),
  /** Eklentinin içerik blokları ve editörde sorulacak alanlar. */
  blocks: z
    .record(
      pluginBlockNameSchema,
      z.object({ label, fields: z.record(identifier, z.object(base)).default({}) }),
    )
    .default({}),
});
export type PackageManifest = z.infer<typeof packageManifestSchema>;

export const storedPackageSchema = z.object({
  manifest: packageManifestSchema,
  createdAt: z.string(),
});
export type StoredPackage = z.infer<typeof storedPackageSchema>;

/** Değerler pakete göre değiştiği için kullanılırken manifestle doğrulanır. */
export const packageValuesSchema = z.record(
  identifier,
  z.union([z.string().max(1000), z.number(), z.boolean()]),
);
export type PackageValues = z.infer<typeof packageValuesSchema>;

export function packageFileKey(name: string, version: string): string {
  return `themes/${name}/${version}/package.zip`;
}

/** Kayıtlı değer ayara uymuyorsa (ör. paket güncellenmişse) varsayılan kullanılır. */
export function settingValue(setting: PackageSetting, stored: unknown): string | number | boolean {
  switch (setting.type) {
    case 'color':
      return colorSchema.safeParse(stored).data ?? setting.default;
    case 'select':
      return setting.options.find(({ value }) => value === stored)?.value ?? setting.default;
    case 'toggle':
      return typeof stored === 'boolean' ? stored : setting.default;
    case 'range':
      return typeof stored === 'number' && stored >= setting.min && stored <= setting.max
        ? stored
        : setting.default;
    case 'image':
      return typeof stored === 'string' ? stored : '';
    case 'text':
      return typeof stored === 'string' ? stored : setting.default;
  }
}

/** `*`, `1.2.3`, `>=1.2.3` veya `^1.2.3`. Anlaşılmayan aralık uyumsuz sayılır. */
export function supportsEngine(range: string, version: string = CORE_VERSION): boolean {
  if (range.trim() === '*') return true;
  const match = /^(\^|>=)?(\d+)\.(\d+)\.(\d+)$/.exec(range.trim());
  if (!match) return false;
  const [current, wanted] = [version, match.slice(2).join('.')].map((text) =>
    text.split('.').map(Number),
  ) as [number[], number[]];
  const first = current.findIndex((part, i) => part !== wanted[i]);
  if (first === -1) return true;
  if (match[1] === undefined || (current[first] ?? 0) < (wanted[first] ?? 0)) return false;
  if (match[1] === '>=') return true;
  // `^`: soldan ilk sıfır olmayan sayı değişemez.
  const major = wanted.findIndex((part) => part !== 0);
  return first > (major === -1 ? 2 : major);
}
