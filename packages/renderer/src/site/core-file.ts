import { hashFile } from '@cfblog/core';

export interface CoreFile {
  /** Başında `/` olmayan dosya yolu. */
  readonly file: string;
  readonly url: string;
}

/** İçeriği değişince adresi de değişen, süresiz önbelleklenebilen dosya. */
export async function coreFile(
  name: string,
  extension: string,
  content: string,
): Promise<CoreFile> {
  const hash = await hashFile(`x.${extension}`, new TextEncoder().encode(content));
  const file = `_core/${name}.${hash.slice(0, 12)}.${extension}`;
  return { file, url: `/${file}` };
}

/** Çekirdeğin sitede yayınladığı dosyaların kaynakları. */
export interface CoreSources {
  /** İçerik bloklarının ortak stili. */
  readonly blockStyles: string;
  /** Island'ları yükleyen küçük script. */
  readonly loader: string;
  /** Okunmayı bildiren script; sayfanın tek Worker isteğini yapar. */
  readonly visit: string;
  readonly islands: Readonly<Record<string, string>>;
}

/** Aynı dosyaların sitedeki adresleri. */
export interface CoreUrls {
  readonly blockStyles: string;
  readonly loader: string;
  readonly visit: string;
  readonly islands: Readonly<Record<string, string>>;
}

export async function placeCoreFiles(
  sources: CoreSources,
): Promise<{ readonly urls: CoreUrls; readonly files: ReadonlyMap<string, string> }> {
  const files = new Map<string, string>();
  const place = async (name: string, extension: string, content: string) => {
    const { file, url } = await coreFile(name, extension, content);
    files.set(file, content);
    return url;
  };
  const islands: Record<string, string> = {};
  for (const [name, code] of Object.entries(sources.islands)) {
    islands[name] = await place(name, 'js', code);
  }
  return {
    urls: {
      blockStyles: await place('blocks', 'css', sources.blockStyles),
      loader: await place('loader', 'js', sources.loader),
      visit: await place('visit', 'js', sources.visit),
      islands,
    },
    files,
  };
}
