import { MAX_PACKAGE_BYTES } from '@cfblog/core';
import { isAllowedPackageFile, parsePackage, type SitePackage } from '@cfblog/renderer';
import { strFromU8, unzipSync } from 'fflate';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 500;
const TEXT = /\.(?:liquid|json|css|js|svg)$/;
/** İşletim sistemlerinin zip'e kendiliğinden eklediği dosyalar. */
const JUNK = /(?:^|\/)(?:__MACOSX\/|\.DS_Store$|Thumbs\.db$)/;

/** Zip'i açar ve doğrular. Sınırlar, açılmadan önce zip'in dizininden denetlenir. */
export function readPackage(zip: Uint8Array): SitePackage {
  if (zip.length > MAX_PACKAGE_BYTES) throw new Error('Paket 10 MB sınırını aşıyor.');
  let total = 0;
  let count = 0;
  const entries = unzip(zip, (name, size) => {
    if (name.endsWith('/') || JUNK.test(name)) return false;
    total += size;
    count += 1;
    if (!isAllowedPackageFile(name)) throw new Error(`Pakette izin verilmeyen dosya: ${name}`);
    if (size > MAX_FILE_BYTES || total > MAX_TOTAL_BYTES || count > MAX_FILES) {
      throw new Error('Paketin içindeki dosyalar çok büyük veya çok fazla.');
    }
    return true;
  });

  const root = commonFolder(Object.keys(entries));
  const files = new Map<string, string | Uint8Array<ArrayBuffer>>();
  for (const [name, bytes] of Object.entries(entries)) {
    const path = name.slice(root.length);
    files.set(path, TEXT.test(path) ? strFromU8(bytes) : new Uint8Array(bytes));
  }
  return parsePackage(files);
}

function unzip(zip: Uint8Array, accept: (name: string, size: number) => boolean) {
  const refused: Error[] = [];
  try {
    return unzipSync(zip, {
      filter({ name, originalSize }) {
        try {
          return accept(name, originalSize);
        } catch (error) {
          if (error instanceof Error) refused.push(error);
          throw error;
        }
      },
    });
  } catch (error) {
    const [reason] = refused;
    if (reason) throw reason;
    throw new Error('Dosya açılamadı; geçerli bir .zip değil.', { cause: error });
  }
}

/** Klasörün kendisi sıkıştırılmışsa her şey tek bir klasörün içindedir. */
function commonFolder(names: readonly string[]): string {
  const folder = /^[^/]+\//.exec(names[0] ?? '')?.[0] ?? '';
  return names.every((name) => name.startsWith(folder)) ? folder : '';
}

/** Yayındaki sitede çalışacak script var mı? */
export function hasScripts({ assets }: SitePackage): boolean {
  return [...assets.keys()].some((name) => name.endsWith('.js'));
}
