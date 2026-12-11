import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  API_TOKEN,
  bucket,
  db,
  OWNER_EMAIL,
  request,
  resetDatabase,
  signToken,
} from './helpers.ts';

const DEPLOY = '/admin/api/deploy';
const API = `https://api.cloudflare.com/client/v4/accounts/${'a'.repeat(32)}/workers`;
const BUNDLE = `export default {};//${'x'.repeat(200_000)}`;
const release = {
  id: 'r1',
  version: '0.1.0',
  bundleKey: 'system/worker/0.1.0/index.js',
  mainModule: 'index.js',
  compatibilityDate: '2026-11-01',
  runWorkerFirst: ['/api/*'],
  bindings: ['DB', 'CF_API_TOKEN'],
  files: { '/admin/index.html': { hash: 'b'.repeat(32), size: 5 } },
};

interface Call {
  readonly url: string;
  readonly authorization: string | null;
  readonly body: string;
}
let calls: Call[];
let token: string;
/** Sıradaki Cloudflare yanıtını değiştirir. */
let reply: (url: string) => Response | undefined;

beforeEach(async () => {
  await resetDatabase();
  await bucket.put('system/release.json', JSON.stringify(release));
  await bucket.put(release.bundleKey, BUNDLE);
  token = await signToken(OWNER_EMAIL);
  calls = [];
  reply = () => undefined;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const call = new Request(url, init);
    calls.push({
      url,
      authorization: call.headers.get('Authorization'),
      body: new TextDecoder().decode(await call.arrayBuffer()),
    });
    return (
      reply(url) ??
      Response.json({ success: true, result: { id: 'v1', jwt: 'yukleme', buckets: [] } })
    );
  });
});
afterEach(() => vi.unstubAllGlobals());

const send = (method: string, path: string, body?: unknown, headers?: Record<string, string>) =>
  request(DEPLOY + path, { method, token, body, ...(headers && { headers }) });

async function finalize(overrides: object = {}) {
  const deployId = crypto.randomUUID();
  await send('PUT', `/manifests/${deployId}`, {});
  const response = await send('POST', '/finalize', {
    deployId,
    baseDeployId: null,
    releaseId: 'r1',
    kind: 'publish',
    filesChanged: 3,
    completionToken: 'tamam',
    headers: '/*\n  X: y\n',
    redirects: '',
    ...overrides,
  });
  return { ...response, deployId };
}

describe('yayın API', () => {
  it('başlangıç bilgisini verir', async () => {
    expect(await send('GET', '/base')).toMatchObject({
      status: 200,
      body: { baseDeployId: null, releaseId: 'r1', protectedFiles: release.files },
    });
    await bucket.delete('system/release.json');
    expect((await send('GET', '/base')).status).toBe(503);
  });

  it('kurulum durumunu bildirir', async () => {
    const install = { baseUrl: 'https://a.b', mediaBaseUrl: 'https://m.b', turnstileSiteKey: 'x' };
    expect((await send('GET', '/setup')).body).toEqual({ needed: true, install: null });
    await bucket.put('system/install.json', JSON.stringify(install));
    await finalize();
    expect((await send('GET', '/setup')).body).toEqual({ needed: false, install });
    await bucket.delete('system/install.json');
  });

  it('manifesti saklar ve geri verir', async () => {
    const id = crypto.randomUUID();
    const manifest = { '/index.html': { hash: 'c'.repeat(32), size: 1 } };
    expect((await send('PUT', `/manifests/${id}`, manifest)).status).toBe(204);
    expect((await send('GET', `/manifests/${id}`)).body).toEqual(manifest);
    expect((await send('GET', `/manifests/${crypto.randomUUID()}`)).status).toBe(404);
    expect((await send('PUT', '/manifests/..%2frelease', manifest)).status).toBe(422);
  });

  it('oturum ve yükleme isteklerini doğru token ile iletir', async () => {
    const session = await send('POST', '/session', { manifest: {} });
    expect(session).toMatchObject({ status: 200, body: { result: { jwt: 'yukleme' } } });
    const upload = await send('POST', '/upload', '--b--', {
      'Content-Type': 'multipart/form-data; boundary=----WebKitFormBoundary7MA4',
      'X-Upload-Token': 'a.b-c_d',
    });
    expect(upload.status).toBe(200);
    expect(calls).toEqual([
      {
        url: `${API}/scripts/cfblog/assets-upload-session`,
        authorization: `Bearer ${API_TOKEN}`,
        body: '{"manifest":{}}',
      },
      {
        url: `${API}/assets/upload?base64=true`,
        authorization: 'Bearer a.b-c_d',
        body: '--b--',
      },
    ]);
    expect((await send('POST', '/upload', 'x', { 'X-Upload-Token': 'a' })).status).toBe(422);
  });

  it('paketi binding listesiyle yükler, yayınlar ve kaydeder', async () => {
    const { status, deployId } = await finalize();
    expect(status).toBe(200);
    expect(calls.map(({ url }) => url)).toEqual([
      `${API}/scripts/cfblog/versions?bindings_inherit=strict`,
      `${API}/scripts/cfblog/deployments`,
    ]);
    const form = calls[0]?.body ?? '';
    expect(form).toContain(BUNDLE);
    const metadata = JSON.parse(/\{"main_module".*\}/.exec(form)?.[0] ?? '') as object;
    expect(metadata).toMatchObject({
      assets: { jwt: 'tamam', config: { run_worker_first: ['/api/*'], _headers: '/*\n  X: y\n' } },
      bindings: [
        { name: 'DB', type: 'inherit' },
        { name: 'CF_API_TOKEN', type: 'inherit' },
      ],
    });
    expect(JSON.parse(calls[1]?.body ?? '')).toMatchObject({
      versions: [{ version_id: 'v1', percentage: 100 }],
    });
    expect((await send('GET', '/base')).body).toMatchObject({ baseDeployId: deployId });
  });

  it('eski sürüme dayanan yayını reddeder, yenisini kabul eder', async () => {
    const { deployId } = await finalize();
    expect((await finalize()).status).toBe(409);
    expect((await finalize({ baseDeployId: deployId })).status).toBe(200);
  });

  it('iki yayın aynı anda başlayamaz; yarıda kalan sonsuza dek engellemez', async () => {
    const start = (date: Date) =>
      db
        .prepare(
          `INSERT INTO deploys (id, kind, status, started_at) VALUES (?, 'publish', 'running', ?)`,
        )
        .bind(crypto.randomUUID(), date.toISOString())
        .run();
    await start(new Date(Date.now() - 10 * 60_000));
    expect((await finalize()).status).toBe(200);
    await db.prepare('DELETE FROM deploys').run();
    await start(new Date());
    expect((await finalize()).status).toBe(409);
  });

  it('Cloudflare reddederse canlı sürüme dokunmaz ve token sızdırmaz', async () => {
    reply = () =>
      Response.json(
        { success: false, errors: [{ code: 10057, message: "inherit binding 'DB' is invalid" }] },
        { status: 400 },
      );
    const response = await finalize();
    expect(response).toMatchObject({ status: 502, body: { error: { code: 'upstream' } } });
    expect(JSON.stringify(response.body)).toContain('10057');
    expect(JSON.stringify(response.body)).not.toContain(API_TOKEN);
    expect(calls).toHaveLength(1);
    expect((await send('GET', '/base')).body).toMatchObject({ baseDeployId: null });
    reply = () => undefined;
    expect((await finalize()).status).toBe(200);
  });

  it('panelden güncelleme yeni paketi yükler ve kaydeder', async () => {
    const id = '0.2.0-abcdef12';
    const next = {
      ...release,
      id,
      version: '0.2.0',
      bundleKey: `system/worker/${id}/index.js`,
      bindings: ['DB'],
    };
    expect((await send('PUT', '/bundles/r1', 'kotu')).status).toBe(409);
    expect((await send('PUT', '/bundles/..%2Fx', 'kotu')).status).toBe(422);
    expect((await send('PUT', `/bundles/${id}`, 'yeni worker')).status).toBe(204);

    const deployId = crypto.randomUUID();
    await send('PUT', `/manifests/${deployId}`, {});
    const update = await send('POST', '/update', {
      deployId,
      baseDeployId: null,
      releaseId: 'r1',
      filesChanged: 1,
      completionToken: 'tamam',
      headers: '',
      redirects: '',
      release: next,
    });
    expect(update.status).toBe(204);
    expect(calls[0]?.body).toContain('yeni worker');
    expect((await send('GET', '/base')).body).toMatchObject({
      releaseId: id,
      baseDeployId: deployId,
      bindings: ['DB'],
    });
  });

  it('API bilgisi eksikse veya adres yabancıysa istek göndermez', async () => {
    const env = {
      DB: db,
      BUCKET: bucket,
      MEDIA: bucket,
      TEAM_DOMAIN: 'https://test.cloudflareaccess.com',
      POLICY_AUD: 'test-aud',
      OWNER_EMAIL,
      CF_API_TOKEN: API_TOKEN,
      CF_ACCOUNT_ID: 'a'.repeat(32),
      CF_SCRIPT_NAME: 'cfblog',
    };
    for (const bad of [{ CF_API_TOKEN: '' }, { CF_API_URL: 'https://kotu.example' }]) {
      const response = await request(`${DEPLOY}/session`, {
        method: 'POST',
        token,
        body: {},
        env: { ...env, ...bad },
      });
      expect(response.status).toBe(503);
    }
    expect(calls).toEqual([]);
  });
});
