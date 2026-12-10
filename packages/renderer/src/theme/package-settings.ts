import { type PackageManifest, type SiteSettings, settingValue } from '@cfblog/core';
import type { ImageFinder } from '../site/media-resolver.ts';

/** Şablona `settings.*` olarak verilen değerler. Görseller `{ src, srcset, … }` ya da `null`. */
export function templateSettings(
  { name, settings }: PackageManifest,
  { packageSettings }: SiteSettings,
  findImage: ImageFinder,
): Readonly<Record<string, unknown>> {
  return Object.fromEntries(
    Object.entries(settings).map(([key, setting]) => {
      const value = settingValue(setting, packageSettings[name]?.[key]);
      return [key, setting.type === 'image' ? findImage(String(value)) : value];
    }),
  );
}

/**
 * Değiştirilmiş ayarlar CSS değişkeni olur: `var(--theme-accent, #0b57d0)`. Serbest metin ve
 * görsel yazılmaz; kalan türler CSS'in dışına taşamayacak biçimde doğrulanmıştır.
 */
export function settingsCss(
  { name, type, settings }: PackageManifest,
  { packageSettings }: SiteSettings,
): string {
  const prefix = type === 'theme' ? 'theme' : name;
  const lines = Object.entries(settings).flatMap(([key, setting]) => {
    if (setting.type === 'text' || setting.type === 'image') return [];
    const value = settingValue(setting, packageSettings[name]?.[key]);
    if (value === setting.default) return [];
    const unit = setting.type === 'range' ? setting.unit : '';
    return `--${prefix}-${key.replaceAll('_', '-')}: ${String(value)}${unit};`;
  });
  return lines.length > 0 ? `:root {\n${lines.join('\n')}\n}\n` : '';
}
