import { hashFile, type SiteManifest } from '@cfblog/core';
import type { BuiltSite } from '@cfblog/renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../src/api/client.ts';
import { targetWidths } from '../src/media/image-processing.ts';
import { DeployClient } from '../src/publish/deploy-client.ts';

const site = (pages: Record<string, string>): BuiltSite => ({
  files: new Map(Object.entries(pages)),
  headers: 'H',
  redirects: 'R',
});
const bytes = (text: string) => new TextEncoder().encode(text);

interface Options {
  readonly protectedFiles?: SiteManifest;
  readonly buckets?: (manifest: SiteManifest) => string[][];
  readonly failOn?: string;
}

/** Panelin API'sini taklit eder ve gelen istekleri kaydeder. */
function setup({ protectedFiles = {}, buckets = () => [], failOn }: Options = {}) {
  const calls: string[] = [];
  const uploads: Record<string, string>[] = [];
  let finalized: unknown = null;
  let remaining = 0;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = url.replace('/admin/api/deploy', '').replace(/[0-9a-f-]{36}/, ':id');
    calls.push(path);
    if (path === failOn) {
      return Response.json({ error: { code: 'upstream', message: 'olmadı' } }, { status: 502 });
    }
    switch (path) {
      case '/base':
        return Response.json({
          baseDeployId: null,
          releaseId: 'r1',
          protectedFiles,
          bindings: ['DB'],
        });
      case '/session': {
        const { manifest } = JSON.parse(init?.body as string) as { manifest: SiteManifest };
        const list = buckets(manifest);
        remaining = list.length;
        return Response.json({ result: { jwt: 'oturum', buckets: list } });
      }
      case '/upload': {
        const form = init?.body as FormData;
        const entries = [...form].map(async ([hash, part]) => [
          hash,
          typeof part === 'string' ? part : atob(await part.text()),
        ]);
        uploads.push(Object.fromEntries(await Promise.all(entries)) as Record<string, string>);
        remaining -= 1;
        return Response.json({ result: remaining === 0 ? { jwt: 'tamam' } : null });
      }
      case '/finalize':
        finalized = JSON.parse(init?.body as string);
        return Response.json({});
      case '/manifests/:id':
        return new Response(null, { status: 204 });
      default:
        return url === '/admin/' ? new Response('panel') : new Response(null, { status: 404 });
    }
  });
  const publish = (pages: Record<string, string>) =>
    new DeployClient(new ApiClient()).publish(
      'publish',
      async () => site(pages),
      () => undefined,
    );
  return { publish, calls, uploads, finalized: () => finalized };
}

afterEach(() => vi.unstubAllGlobals());

describe('DeployClient', () => {
  it('istenen dosyaları paket paket yükler, son jetonla yayına alır', async () => {
    const { publish, calls, uploads, finalized } = setup({
      buckets: (manifest) => Object.values(manifest).map(({ hash }) => [hash]),
    });
    const result = await publish({ 'index.html': 'ğ', 'a/index.html': 'a' });
    expect(result).toEqual({ filesChanged: 2, warning: null });
    expect(calls).toEqual([
      '/base',
      '/session',
      '/upload',
      '/upload',
      '/manifests/:id',
      '/finalize',
    ]);
    expect(uploads).toHaveLength(2);
    expect(finalized()).toMatchObject({
      completionToken: 'tamam',
      releaseId: 'r1',
      headers: 'H',
      redirects: 'R',
    });
  });

  it('hiç dosya istenmezse oturum jetonuyla tamamlar', async () => {
    const { publish, finalized } = setup();
    await publish({ 'index.html': 'x' });
    expect(finalized()).toMatchObject({ completionToken: 'oturum' });
  });

  it.each(['/session', '/upload', '/manifests/:id'])(
    '%s başarısızsa yayına almaz',
    async (step) => {
      const { publish, finalized } = setup({
        failOn: step,
        buckets: (manifest) => [Object.values(manifest).map(({ hash }) => hash)],
      });
      await expect(publish({ 'index.html': 'x' })).rejects.toThrow('olmadı');
      expect(finalized()).toBeNull();
    },
  );

  it('istenen panel dosyasını yayından alır, özeti tutmazsa durur', async () => {
    const panel = async (content: string) => ({
      '/admin/index.html': { hash: await hashFile('/admin/index.html', bytes(content)), size: 5 },
    });
    const buckets = (manifest: SiteManifest) => [[manifest['/admin/index.html']?.hash ?? '']];

    const good = setup({ protectedFiles: await panel('panel'), buckets });
    await good.publish({ 'index.html': 'x' });
    expect(Object.values(good.uploads[0] ?? {})).toEqual(['panel']);

    const bad = setup({ protectedFiles: await panel('başka'), buckets });
    await expect(bad.publish({ 'index.html': 'x' })).rejects.toThrow('/admin/index.html');
    expect(bad.finalized()).toBeNull();
  });
});

describe('targetWidths', () => {
  it.each([
    [4000, [480, 960, 1600]],
    [1600, [480, 960, 1600]],
    [1000, [480, 960, 1000]],
    [300, [300]],
  ])('%i px görsel için %j üretir', (width, expected) => {
    expect(targetWidths(width)).toEqual(expected);
  });
});
