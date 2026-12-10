import { parseThemePackage, type ThemePackage } from '@cfblog/renderer';

const minimal = import.meta.glob<string>('../minimal/**/*.{json,liquid,css,js}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Dahili temanın panele gömülü hali; tarayıcıda kullanılır. */
export function bundledTheme(): ThemePackage {
  return parseThemePackage(
    new Map(Object.entries(minimal).map(([path, text]) => [path.replace('../minimal/', ''), text])),
  );
}
