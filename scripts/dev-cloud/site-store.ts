import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { contentTypeOf, type SiteManifest } from '@cfblog/core';

export interface Deployment {
  readonly manifest: SiteManifest;
  readonly headers: string;
  readonly redirects: string;
}

export interface ServedFile {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Buffer | null;
}

/** Yayınlanan dosyaları diskte tutar ve Cloudflare'in sunduğu kurallarla sunar. */
export class SiteStore {
  readonly #dir: string;

  constructor(dir: string) {
    this.#dir = dir;
    mkdirSync(join(dir, 'files'), { recursive: true });
  }

  has(hash: string): boolean {
    return existsSync(join(this.#dir, 'files', hash));
  }

  write(hash: string, content: Uint8Array): void {
    writeFileSync(join(this.#dir, 'files', hash), content);
  }

  deploy(deployment: Deployment): void {
    writeFileSync(join(this.#dir, 'live.json'), JSON.stringify(deployment));
  }

  serve(path: string): ServedFile {
    const file = join(this.#dir, 'live.json');
    if (!existsSync(file)) {
      return { status: 404, headers: {}, body: Buffer.from('Henuz yayin yapilmadi.') };
    }
    const { manifest, headers, redirects } = JSON.parse(readFileSync(file, 'utf8')) as Deployment;

    for (const line of redirects.split('\n')) {
      const [from, to, code] = line.split(' ');
      if (from === path && to) {
        return { status: Number(code), headers: { Location: to }, body: null };
      }
    }
    const read = (name: string) => {
      const hash = manifest[name]?.hash;
      return hash === undefined ? null : readFileSync(join(this.#dir, 'files', hash));
    };
    const extra = headersFor(headers, path);
    const candidates = path.endsWith('/') ? [`${path}index.html`] : [path, `${path}.html`];
    for (const name of candidates) {
      const body = read(name);
      if (body) {
        return { status: 200, headers: { 'Content-Type': contentTypeOf(name), ...extra }, body };
      }
    }
    if (read(`${path}/index.html`)) {
      return { status: 307, headers: { Location: `${path}/` }, body: null };
    }
    return {
      status: 404,
      headers: { 'Content-Type': contentTypeOf('404.html'), ...extra },
      body: read('/404.html'),
    };
  }
}

/** `_headers` kurallarından bu yola uyanlar. */
function headersFor(rules: string, path: string): Record<string, string> {
  const result: Record<string, string> = {};
  let matches = false;
  for (const line of rules.split('\n').filter(Boolean)) {
    if (!line.startsWith(' ')) {
      matches = line.endsWith('*') ? path.startsWith(line.slice(0, -1)) : line === path;
    } else if (matches && line.trim().startsWith('! ')) {
      Reflect.deleteProperty(result, line.trim().slice(2));
    } else if (matches) {
      const at = line.indexOf(':');
      result[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
  }
  return result;
}
