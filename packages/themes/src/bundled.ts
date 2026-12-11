import { extendTheme, parsePackage, type SitePackage } from '@cfblog/renderer';

const EXTENDED = ['dergi', 'dokumantasyon', 'vitrin'];

const texts = import.meta.glob<string>(
  '../{minimal,dergi,dokumantasyon,vitrin}/**/*.{json,liquid,css,js}',
  { query: '?raw', import: 'default', eager: true },
);
const fonts = import.meta.glob<string>('../vitrin/**/*.woff2', {
  query: '?url',
  import: 'default',
  eager: true,
});

/** Dahili temaların panele gömülü hali; tarayıcıda kullanılır. Varsayılan tema baştadır. */
export async function bundledThemes(): Promise<readonly SitePackage[]> {
  const files = [...Object.entries(texts), ...(await loadFonts())];
  const byTheme = Map.groupBy(files, ([path]) => path.split('/')[1] ?? '');
  const parse = (name: string) =>
    parsePackage(
      new Map(byTheme.get(name)?.map(([path, file]) => [path.split('/').slice(2).join('/'), file])),
    );
  const base = parse('minimal');
  return [base, ...EXTENDED.map((name) => extendTheme(parse(name), base))];
}

function loadFonts(): Promise<readonly (readonly [string, Uint8Array<ArrayBuffer>])[]> {
  return Promise.all(
    Object.entries(fonts).map(async ([path, url]) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Temanın yazı tipi indirilemedi. Yeniden deneyin.');
      return [path, new Uint8Array(await response.arrayBuffer())] as const;
    }),
  );
}
