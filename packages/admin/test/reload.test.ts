import { CORE_VERSION } from '@cfblog/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reloadIntoNewPanel, resumeUpdate } from '../src/update/reload.ts';
import { errorMessage } from '../src/ui/use-load.ts';

const FILE = 'https://blog.example.com/admin/assets/src-1.js';
const ERROR = new TypeError(`error loading dynamically imported module: ${FILE}`);
const HTML = '<script type="module" src="/admin/assets/yeni.js"></script>';

const store = new Map<string, string>();
const reload = vi.fn();
const rebuild = vi.fn();
const fetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();

/** Bekleme süreleri atlanarak sonuna kadar çalıştırılır. */
async function finish(work: Promise<void>) {
  await vi.runAllTimersAsync();
  await work;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('location', { reload });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  store.clear();
});

describe('güncelleme sonrası yenileme', () => {
  const files = {
    version: '9.9.9',
    panel: new Map([
      ['/admin/index.html', new TextEncoder().encode(HTML)],
      ['/admin/assets/yeni.js', new Uint8Array()],
      ['/admin/assets/parca.js', new Uint8Array()],
    ]),
  } as unknown as Parameters<typeof reloadIntoNewPanel>[0];

  it('panelin bütün dosyaları yayılana kadar bekler', async () => {
    let round = 0;
    fetchMock.mockImplementation(async (path) => {
      if (path === '/admin/') return new Response(++round === 1 ? 'eski' : HTML);
      if (path.endsWith('parca.js') && round++ < 4) return new Response(null, { status: 404 });
      return new Response();
    });
    await finish(reloadIntoNewPanel(files));
    const asked = fetchMock.mock.calls.filter(([path]) => path.endsWith('parca.js'));
    expect(asked.length).toBeGreaterThan(1);
    expect(asked.every(([, init]) => init?.cache === 'no-store')).toBe(true);
    expect(fetchMock.mock.calls.filter(([path]) => path.endsWith('yeni.js'))).toHaveLength(1);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('dosyalar hiç gelmezse de sonunda yeniler', async () => {
    fetchMock.mockRejectedValue(new TypeError('ağ'));
    await finish(reloadIntoNewPanel(files));
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe('güncelleme sonrası yayın', () => {
  it('güncelleme yoksa hiçbir şey yapmaz', async () => {
    const load = vi.fn();
    await finish(resumeUpdate(load, rebuild));
    expect(load).not.toHaveBeenCalled();
    expect(rebuild).not.toHaveBeenCalled();
  });

  it('siteyi bir kez yayınlar', async () => {
    store.set('cfblog:updated', CORE_VERSION);
    await finish(resumeUpdate(async () => undefined, rebuild));
    await finish(resumeUpdate(async () => undefined, rebuild));
    expect(rebuild).toHaveBeenCalledOnce();
  });

  it('eksik parçayı yeniden ister, hakkı bitince yayını dener', async () => {
    store.set('cfblog:updated', CORE_VERSION);
    fetchMock.mockResolvedValue(new Response());
    const load = () => Promise.reject(ERROR);
    await finish(resumeUpdate(load, rebuild));
    expect(fetchMock).toHaveBeenCalledWith(FILE, { cache: 'reload' });
    expect(reload).toHaveBeenCalledOnce();
    expect(rebuild).not.toHaveBeenCalled();

    for (let i = 0; i < 5; i++) await finish(resumeUpdate(load, rebuild));
    expect(reload).toHaveBeenCalledTimes(5);
    expect(rebuild).toHaveBeenCalledOnce();
    expect(store.size).toBe(0);
  });

  it('hatayı anlaşılır dille söyler', () => {
    expect(errorMessage(ERROR)).toContain('Sayfayı yenileyip yeniden deneyin.');
    expect(errorMessage(new Error('Başka hata'))).toBe('Başka hata');
  });
});
