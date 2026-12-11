const BLOCK = 512;
type Bytes = Uint8Array<ArrayBuffer>;
export type FakePackage = { readonly tarball: Bytes; readonly integrity: string };

/** npm paketi üretir: `.tgz` ve npm kaydındaki özeti. */
export async function fakePackage(files: Readonly<Record<string, string>>): Promise<FakePackage> {
  const entries = Object.entries(files).flatMap(([name, content]) => {
    const path = `package/${name}`;
    return path.length > 100
      ? [...entry('PaxHeader', 'x', pax(path)), ...entry('kisa', '0', content)]
      : entry(path, '0', content);
  });
  const tar = new Blob([...entries, new Uint8Array(2 * BLOCK)]);
  const zipped = tar.stream().pipeThrough(new CompressionStream('gzip'));
  const tarball = new Uint8Array(await new Response(zipped).arrayBuffer());
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-512', tarball));
  return { tarball, integrity: `sha512-${btoa(String.fromCharCode(...digest))}` };
}

/** Bir blog kurulumunun panelden geçebileceği sürüm. */
export function fakeRelease(
  panelHtml: string,
  overrides: Readonly<Record<string, string>> = {},
): Promise<FakePackage> {
  return fakePackage({
    'files/update.json': JSON.stringify({ panelFrom: '0.0.1' }),
    'files/worker.js': 'export default {};',
    'files/worker.config.json': JSON.stringify({
      name: 'cfblog',
      compatibilityDate: '2026-11-01',
      assets: { runWorkerFirst: ['/api/*', '/admin/api/*'] },
      env: {
        DB: { type: 'd1' },
        BUCKET: { type: 'r2' },
        MEDIA: { type: 'r2' },
        YENI_ANAHTAR: { type: 'secret' },
      },
    }),
    'files/panel/admin/index.html': panelHtml,
    ...overrides,
  });
}

const encode = (text: string): Bytes => new TextEncoder().encode(text);

function pax(path: string): string {
  const rest = ` path=${path}\n`;
  const size = encode(rest).length;
  let length = size;
  while (String(length).length + size !== length) length += 1;
  return `${length}${rest}`;
}

function entry(name: string, type: string, content: string): Bytes[] {
  const body = encode(content);
  const header = new Uint8Array(BLOCK);
  header.set(encode(name), 0);
  header.set(encode(`${body.length.toString(8).padStart(11, '0')} `), 124);
  header.set(encode(type), 156);
  header.set(encode('ustar'), 257);
  return [header, body, new Uint8Array((BLOCK - (body.length % BLOCK)) % BLOCK)];
}
