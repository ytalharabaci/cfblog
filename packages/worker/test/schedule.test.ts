import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { HOURLY, runScheduled } from '../src/scheduled.ts';
import { appEnv, bucket, OWNER_EMAIL, request, resetDatabase, signToken } from './helpers.ts';

const MINUTE = 60_000;
const release = {
  id: 'r1',
  version: '0.1.0',
  bundleKey: 'system/worker/0.1.0/index.js',
  mainModule: 'index.js',
  compatibilityDate: '2026-11-01',
  runWorkerFirst: ['/api/*'],
  bindings: ['DB'],
  files: {},
};

let token: string;
let deployed: string[];
let mails: { subject: string }[];
let failActivation: boolean;

beforeEach(async () => {
  await resetDatabase();
  await bucket.put('system/release.json', JSON.stringify(release));
  await bucket.put(release.bundleKey, 'export default {};');
  token = await signToken(OWNER_EMAIL);
  deployed = [];
  mails = [];
  failActivation = false;
  let version = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const body = await new Response(init.body).text();
    if (url.includes('/versions')) {
      return Response.json({ result: { id: `surum-${(version += 1)}` } });
    }
    if (failActivation) return Response.json({ errors: [] }, { status: 500 });
    const { versions } = JSON.parse(body) as { versions: { version_id: string }[] };
    deployed.push(versions[0]?.version_id ?? '');
    return Response.json({ result: {} });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const admin = (method: string, path: string, body?: unknown) =>
  request(`/admin/api${path}`, { method, token, body });
const base = async () =>
  z.object({ baseDeployId: z.string().nullable() }).parse((await admin('GET', '/deploy/base')).body)
    .baseDeployId;
const built = async (baseDeployId: string | null) => {
  const deployId = crypto.randomUUID();
  await admin('PUT', `/deploy/manifests/${deployId}`, {});
  return {
    deployId,
    baseDeployId,
    releaseId: 'r1',
    filesChanged: 1,
    completionToken: 'tamam',
    headers: '',
    redirects: '',
  };
};

async function schedulePost(title: string, minutes: number) {
  const publishedAt = new Date(Date.now() + minutes * MINUTE).toISOString();
  const { body } = await admin('POST', '/posts', { title, status: 'scheduled', publishedAt });
  return z.object({ id: z.string(), version: z.number() }).parse(body);
}
async function prepare(post: { id: string; version: number }, baseDeployId: string | null) {
  const version = await built(baseDeployId);
  const response = await admin('POST', '/deploy/schedule', {
    ...version,
    postId: post.id,
    postVersion: post.version,
  });
  return { id: version.deployId, status: response.status };
}
async function publishNow() {
  const version = await built(await base());
  const { status } = await admin('POST', '/deploy/finalize', { ...version, kind: 'publish' });
  expect(status).toBe(200);
  deployed = [];
}
const statusOf = async (id: string) =>
  z.object({ status: z.string() }).parse((await admin('GET', `/posts/${id}`)).body).status;
const schedule = async () =>
  z
    .object({ items: z.array(z.object({ title: z.string(), isReady: z.boolean() })) })
    .parse((await admin('GET', '/deploy/schedule')).body)
    .items.map(({ title, isReady }) => [title, isReady]);

async function cron(minutes = 0) {
  if (minutes > 0) {
    vi.useFakeTimers({ now: Date.now() + minutes * MINUTE, toFake: ['Date'] });
    token = await signToken(OWNER_EMAIL);
  }
  const context = createExecutionContext();
  const env = {
    ...appEnv,
    MAIL_FROM: 'blog@example.com',
    MAILER: { send: async (mail: { subject: string }) => mails.push(mail) },
  };
  await runScheduled('*/5 * * * *', env, (task) => context.waitUntil(task));
  await waitOnExecutionContext(context);
}

describe('zamanlanmış yayın', () => {
  it('zamanı gelince yayına alır, öncesinde dokunmaz', async () => {
    const post = await schedulePost('Yarın', 60);
    expect(await schedule()).toEqual([['Yarın', false]]);
    const { id, status } = await prepare(post, null);
    expect(status).toBe(204);
    expect(await schedule()).toEqual([['Yarın', true]]);
    await cron();
    expect(deployed).toEqual([]);

    await cron(61);
    expect(deployed).toEqual(['surum-1']);
    expect(await statusOf(post.id)).toBe('published');
    expect(await base()).toBe(id);
    expect(await schedule()).toEqual([]);
    await cron();
    expect(deployed).toHaveLength(1);
  });

  it('birden çok yazı sırayla, birbirinin üzerine yayınlanır', async () => {
    const second = await schedulePost('İkinci', 20);
    const first = await schedulePost('Birinci', 10);
    const { id } = await prepare(first, null);
    expect((await prepare(second, null)).status).toBe(409);
    await prepare(second, id);
    await cron(15);
    expect(deployed).toEqual(['surum-1']);
    await cron(15);
    expect(deployed).toEqual(['surum-1', 'surum-2']);
    expect(await statusOf(second.id)).toBe('published');
  });

  it('araya yayın girerse asla yayınlamaz, bir kez haber verir', async () => {
    const first = await schedulePost('Birinci', 10);
    const second = await schedulePost('İkinci', 11);
    const { id } = await prepare(first, null);
    await prepare(second, id);
    await publishNow();
    expect(await schedule()).toEqual([
      ['Birinci', false],
      ['İkinci', false],
    ]);
    await cron(30);
    await cron();
    expect(deployed).toEqual([]);
    expect(await statusOf(first.id)).toBe('scheduled');
    expect(mails).toMatchObject([{ subject: 'Zamanlanmış yazı yayınlanamadı: Birinci' }]);

    await admin('DELETE', '/deploy/schedule');
    const again = await prepare(first, await base());
    await prepare(second, again.id);
    await cron();
    expect(deployed).toHaveLength(2);
  });

  it.each([
    ['değiştirilen', { contentMd: 'yeni' }],
    ['taslağa alınan', { status: 'draft' }],
    ['çöpe atılan', { status: 'trashed' }],
    ['ertelenen', { publishedAt: '2099-01-01T00:00:00Z' }],
  ])('%s yazının eski sürümünü yayınlamaz', async (_name, changes) => {
    const post = await schedulePost('Yazı', 10);
    await prepare(post, null);
    const { status } = await admin('PUT', `/posts/${post.id}`, {
      version: post.version,
      ...changes,
    });
    expect(status).toBe(200);
    await cron(20);
    expect(deployed).toEqual([]);
    expect(await statusOf(post.id)).not.toBe('published');
  });

  it('aynı anda çalışan iki cron bir kez yayınlar', async () => {
    const post = await schedulePost('Yazı', 10);
    await prepare(post, null);
    vi.useFakeTimers({ now: Date.now() + 20 * MINUTE, toFake: ['Date'] });
    await Promise.all([cron(), cron()]);
    expect(deployed).toEqual(['surum-1']);
    expect(mails).toEqual([]);
  });

  it('Cloudflare hata verirse bekler, sonra yeniden dener', async () => {
    const post = await schedulePost('Yazı', 10);
    await prepare(post, null);
    failActivation = true;
    await cron(20);
    await cron();
    expect(await statusOf(post.id)).toBe('scheduled');
    expect(mails).toHaveLength(1);
    failActivation = false;
    await cron();
    expect(await statusOf(post.id)).toBe('published');
  });

  it('zamanlanmamış veya sürümü eski yazı için sürüm kabul edilmez', async () => {
    const post = await schedulePost('Yazı', 10);
    expect((await prepare({ ...post, version: 9 }, null)).status).toBe(409);
    expect((await prepare({ id: 'yok', version: 1 }, null)).status).toBe(409);
    expect((await prepare(post, 'baska')).status).toBe(409);
  });

  it('derleme verisine zamanlanmış yazı yalnızca istenirse girer', async () => {
    await schedulePost('Gizli', 10);
    const posts = async (query: string) =>
      JSON.stringify((await admin('GET', `/site/posts${query}`)).body);
    expect(await posts('')).not.toContain('Gizli');
    expect(await posts('?scheduled=true')).toContain('Gizli');
  });
});

describe('istatistik', () => {
  it('saatlik özet yazılır ve panelden okunur', async () => {
    const { body } = await admin('POST', '/posts', { title: 'Yazı', status: 'published' });
    const { id } = z.object({ id: z.string() }).parse(body);
    const authorizations = new Set<string | null>();
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      authorizations.add(new Headers(init.headers).get('Authorization'));
      const rows = (init.body as string).includes('blob1')
        ? [
            { name: id, views: '7' },
            { name: 'silinmis', views: '3' },
          ]
        : [{ name: 'x', views: '10' }];
      return Response.json({ data: rows });
    });
    await bucket.delete('system/stats.json');
    expect(await admin('GET', '/stats')).toMatchObject({
      body: { configured: false, stats: null },
    });
    await runScheduled(HOURLY, { ...appEnv, CF_ANALYTICS_TOKEN: 'okuma' }, () => undefined);
    expect([...authorizations]).toEqual(['Bearer okuma']);
    expect(await admin('GET', '/stats')).toMatchObject({
      body: {
        stats: {
          posts: [{ id, name: 'Yazı', path: '/blog/yazi/', views: 7 }],
          countries: [{ views: 10 }],
        },
      },
    });
  });
});
