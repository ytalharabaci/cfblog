import { CORE_VERSION } from '@cfblog/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FakePackage, fakePackage, fakeRelease } from './fake-package.ts';
import { downloadRelease, findNewRelease, releaseFor } from '../src/update/new-release.ts';
import { readTarball } from '../src/update/read-tarball.ts';

const TARBALL = 'https://registry.npmjs.org/cfblog/-/cfblog-9.9.9.tgz';
const BOUND = ['DB', 'BUCKET', 'MEDIA'];

function serve({ tarball, integrity }: FakePackage, version = '9.9.9', releaseNotes?: unknown) {
  vi.stubGlobal('fetch', async (url: string) =>
    url === TARBALL
      ? new Response(tarball)
      : Response.json({ version, dist: { tarball: TARBALL, integrity }, releaseNotes }),
  );
}
const download = async (pack: FakePackage) => {
  serve(pack);
  const found = await findNewRelease();
  if (!found) throw new Error('sürüm bulunamadı');
  return downloadRelease(found);
};

afterEach(() => vi.unstubAllGlobals());

describe('panelden güncelleme', () => {
  it('npm paketini uzun adlarıyla açar', async () => {
    const long = `files/${'uzun/'.repeat(30)}ş.js`;
    const { tarball } = await fakePackage({ 'a.txt': 'x'.repeat(600), [long]: 'son', bos: '' });
    const files = await readTarball(tarball);
    expect([...files.keys()]).toEqual(['a.txt', long, 'bos']);
    expect(files.get('a.txt')).toHaveLength(600);
    expect(new TextDecoder().decode(files.get(long))).toBe('son');
  });

  it('yalnızca daha yeni sürümü bildirir', async () => {
    serve(await fakeRelease('x'), CORE_VERSION);
    expect(await findNewRelease()).toBeNull();
    serve(await fakeRelease('x'));
    expect(await findNewRelease()).toMatchObject({ version: '9.9.9' });
  });

  it('kurulu sürümden sonraki notları verir, bozuk notu yok sayar', async () => {
    const pack = await fakeRelease('x');
    const yeni = { version: '9.9.9', notes: ['Yeni tema'] };
    serve(pack, '9.9.9', [yeni, { version: CORE_VERSION, notes: ['Eski'] }]);
    expect(await findNewRelease()).toMatchObject({ releaseNotes: [yeni] });
    serve(pack, '9.9.9', 'bozuk');
    expect(await findNewRelease()).toMatchObject({ releaseNotes: [] });
  });

  it('paketi hazırlar; kurulu olmayan secret atlanır', async () => {
    const files = await download(await fakeRelease('yeni'));
    expect([...files.panel.keys()]).toEqual(['/admin/index.html']);
    expect(files.id).toMatch(/^9\.9\.9-[0-9a-f]{8}$/);
    expect(releaseFor(files, BOUND)).toMatchObject({ version: '9.9.9', bindings: BOUND });
  });

  it('özeti tutmayan paketi kurmaz', async () => {
    await expect(
      download({ ...(await fakeRelease('x')), integrity: 'sha512-yanlis' }),
    ).rejects.toThrow('uyuşmuyor');
  });

  it('yeni kaynak veya elle adım gerekirse terminale yönlendirir', async () => {
    const files = await download(await fakeRelease('x'));
    expect(() => releaseFor(files, ['DB'])).toThrow('npx cfblog@latest update');
    const rules = { 'files/update.json': JSON.stringify({ panelFrom: '9.0.0' }) };
    await expect(download(await fakeRelease('x', rules))).rejects.toThrow(
      'npx cfblog@latest update',
    );
  });
});
