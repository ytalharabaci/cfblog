import { describe, expect, it } from 'vitest';
import {
  composeManifest,
  ConflictError,
  countChanges,
  type DeployLog,
  DeployService,
  fileUrlPath,
  finalizeDeployInputSchema,
  hashFile,
  isMediaFileKey,
  type Release,
  type VersionDeployer,
} from '../src/index.ts';

const bytes = (text: string) => new TextEncoder().encode(text);
const entry = (hash: string) => ({ hash: hash.repeat(32), size: 1 });

describe('manifest', () => {
  const site = new Map([['/index.html', { bytes: bytes('a'), hash: 'a'.repeat(32) }]]);

  it('panel dosyalarını korur, derlemede olmayan sayfayı düşürür', () => {
    const manifest = composeManifest(site, { '/admin/index.html': entry('b') });
    expect(Object.keys(manifest).sort()).toEqual(['/admin/index.html', '/index.html']);
  });

  it('site panel dosyası yazamaz', () => {
    const file = { bytes: bytes(''), hash: 'a' };
    const path = '/admin/index.html';
    expect(() => composeManifest(new Map([[path, file]]), {})).toThrow(path);
  });

  it('değişen, eklenen ve silinen dosyaları sayar', () => {
    const before = { '/a': entry('1'), '/b': entry('2'), '/c': entry('3') };
    const after = { '/a': entry('1'), '/b': entry('9'), '/d': entry('4') };
    expect(countChanges(before, after)).toBe(3);
  });

  it('özet 32 hex karakterdir; içerik ve uzantıyla değişir', async () => {
    const hash = await hashFile('/a.html', bytes('x'));
    expect(hash).toMatch(/^[0-9a-f]{32}$/);
    expect(await hashFile('/b.html', bytes('x'))).toBe(hash);
    expect(await hashFile('/a.css', bytes('x'))).not.toBe(hash);
    expect(await hashFile('/a.html', bytes('y'))).not.toBe(hash);
  });

  it('dosyanın adresini bulur', () => {
    expect(['/index.html', '/admin/index.html', '/404.html', '/a.css'].map(fileUrlPath)).toEqual([
      '/',
      '/admin/',
      '/404',
      '/a.css',
    ]);
  });
});

describe('görsel yolu', () => {
  const id = '0b9d4a52-1111-4222-8333-123456789abc';
  it('yalnızca beklenen kalıbı kabul eder', () => {
    expect(isMediaFileKey(`media/2026/12/${id}-480.webp`)).toBe(true);
    for (const key of [
      `media/2026/13/${id}-480.webp`,
      `media/2026/12/${id}-480.svg`,
      `media/2026/12/../../system/release.json`,
      `system/worker/${id}-480.webp`,
      `media/2026/12/${id}-0.webp`,
    ]) {
      expect(isMediaFileKey(key), key).toBe(false);
    }
  });
});

describe('DeployService', () => {
  const release: Release = {
    id: 'r1',
    version: '0.1.0',
    bundleKey: 'system/worker/0.1.0/index.js',
    mainModule: 'index.js',
    compatibilityDate: '2026-11-01',
    runWorkerFirst: [],
    bindings: ['DB'],
    files: {},
  };
  const input = {
    deployId: '0b9d4a52-1111-4222-8333-123456789abc',
    baseDeployId: null,
    releaseId: 'r1',
    kind: 'publish' as const,
    filesChanged: 1,
    completionToken: 't',
    headers: '',
    redirects: '',
  };

  function setup(
    options: { begin?: boolean; manifest?: boolean; fail?: boolean; release?: Release | null } = {},
  ) {
    const finished: (string | null)[] = [];
    const deployed: string[] = [];
    const written: string[] = [];
    const log: DeployLog = {
      latestId: async () => null,
      begin: async () => options.begin ?? true,
      finish: async (_id, _at, error) => void finished.push(error),
    };
    const deployer: VersionDeployer = {
      upload: async ({ id }) => {
        if (options.fail) throw new Error('olmadı');
        return id;
      },
      activate: async (id) => void deployed.push(id),
    };
    const service = new DeployService({
      log,
      deployer,
      releases: {
        install: async () => null,
        writeRelease: async ({ id }) => void written.push(id),
        current: async () => (options.release === undefined ? release : options.release),
      },
      manifests: { exists: async () => options.manifest ?? true },
      notifications: { send: () => undefined },
      clock: { now: () => new Date(0) },
    });
    return { service, finished, deployed, written };
  }

  it('yayınlar ve başarıyı kaydeder', async () => {
    const { service, finished, deployed } = setup();
    await service.finalize(input);
    expect({ finished, deployed }).toEqual({ finished: [null], deployed: ['r1'] });
  });

  describe('güncelleme', () => {
    const next: Release = {
      ...release,
      id: '0.10.0-abcdef12',
      version: '0.10.0',
      bundleKey: 'system/worker/0.10.0-abcdef12/index.js',
      files: { '/admin/index.html': entry('a') },
    };

    it('yeni sürümü yayınlar ve kaydeder', async () => {
      const { service, deployed, written } = setup();
      await service.update({ ...input, release: next });
      expect({ deployed, written }).toEqual({ deployed: [next.id], written: [next.id] });
    });

    it('yayın başarısızsa kurulu sürümün kaydı değişmez', async () => {
      const { service, written } = setup({ fail: true });
      await expect(service.update({ ...input, release: next })).rejects.toThrow('olmadı');
      expect(written).toEqual([]);
    });

    it.each([
      ['eski sürüm', { version: '0.1.0' }, 'conflict'],
      ['kurulu olmayan binding', { bindings: ['DB', 'BASKA'] }, 'validation'],
      ['başka paket', { bundleKey: 'system/worker/baska/index.js' }, 'validation'],
      ['panel dışı dosya', { files: { '/index.html': entry('a') } }, 'validation'],
    ])('%s kurulmaz', async (_, change, code) => {
      const { service, deployed } = setup();
      const update = service.update({ ...input, release: { ...next, ...change } });
      await expect(update).rejects.toMatchObject({ code });
      expect(deployed).toEqual([]);
    });
  });

  it('eşzamanlı yayında çakışma verir, hiçbir şey yayınlamaz', async () => {
    const { service, deployed } = setup({ begin: false });
    await expect(service.finalize(input)).rejects.toBeInstanceOf(ConflictError);
    expect(deployed).toEqual([]);
  });

  it('panel sürümü değişmişse çakışma verir', async () => {
    const { service } = setup();
    await expect(service.finalize({ ...input, releaseId: 'eski' })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it('başarısız yayını hata olarak kaydeder', async () => {
    const { service, finished } = setup({ fail: true });
    await expect(service.finalize(input)).rejects.toThrow('olmadı');
    expect(finished).toEqual(['olmadı']);
  });

  it('manifest veya kurulum yoksa başlamaz', async () => {
    await expect(setup({ manifest: false }).service.finalize(input)).rejects.toMatchObject({
      code: 'validation',
    });
    await expect(setup({ release: null }).service.base()).rejects.toMatchObject({
      code: 'unavailable',
    });
  });

  it('deployId yol olarak kullanıldığı için UUID olmalıdır', () => {
    expect(finalizeDeployInputSchema.safeParse({ ...input, deployId: '../x' }).success).toBe(false);
  });
});
