const BLOCK = 512;

/** npm paketini (`.tgz`) açar. Anahtarlar baştaki `package/` olmadan dosya yollarıdır. */
export async function readTarball(
  tarball: Uint8Array<ArrayBuffer>,
): Promise<ReadonlyMap<string, Uint8Array<ArrayBuffer>>> {
  const unzipped = new Blob([tarball]).stream().pipeThrough(new DecompressionStream('gzip'));
  const tar = new Uint8Array(await new Response(unzipped).arrayBuffer());
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  let longName: string | null = null;

  for (let at = 0; at + BLOCK <= tar.length && tar[at] !== 0;) {
    const header = tar.subarray(at, at + BLOCK);
    const size = parseInt(text(header, 124, 12), 8);
    if (!Number.isInteger(size) || at + BLOCK + size > tar.length) {
      throw new Error('İndirilen paket bozuk.');
    }
    const content = tar.slice(at + BLOCK, at + BLOCK + size);
    const type = text(header, 156, 1);
    if (type === 'x') {
      // 100 karakteri aşan adlar önceki kayıtta gelir.
      longName = /^\d+ path=(.+)$/m.exec(new TextDecoder().decode(content))?.[1] ?? null;
    } else {
      const prefix = text(header, 345, 155);
      const name = longName ?? (prefix ? `${prefix}/` : '') + text(header, 0, 100);
      if (type === '0' || type === '') files.set(name.replace(/^package\//, ''), content);
      longName = null;
    }
    at += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
  }
  return files;
}

function text(header: Uint8Array, start: number, length: number): string {
  const [value = ''] = new TextDecoder().decode(header.subarray(start, start + length)).split('\0');
  return value.trim();
}
