import { extendTheme, parsePackage, type SitePackage } from '@cfblog/renderer';

const files = import.meta.glob<string>(
  '../{minimal,dergi,dokumantasyon}/**/*.{json,liquid,css,js}',
  { query: '?raw', import: 'default', eager: true },
);

/** Dahili temaların panele gömülü hali; tarayıcıda kullanılır. Varsayılan tema baştadır. */
export function bundledThemes(): readonly SitePackage[] {
  const byTheme = Map.groupBy(Object.entries(files), ([path]) => path.split('/')[1] ?? '');
  const parse = (name: string) =>
    parsePackage(
      new Map(byTheme.get(name)?.map(([path, text]) => [path.split('/').slice(2).join('/'), text])),
    );
  const base = parse('minimal');
  return [base, ...['dergi', 'dokumantasyon'].map((name) => extendTheme(parse(name), base))];
}
