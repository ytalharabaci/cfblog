import type { SiteSettings } from '@cfblog/core';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createInteractions } from '../src/container.ts';
import { appEnv, db, OWNER_EMAIL, request, resetDatabase, signToken } from './helpers.ts';

let token: string;
let verified: string[];

beforeEach(async () => {
  await resetDatabase();
  token = await signToken(OWNER_EMAIL);
  verified = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const answer = (init.body as URLSearchParams).get('response') ?? '';
    verified.push(answer);
    return Response.json({ success: answer === 'gecerli' });
  });
  await saveSettings({});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const admin = (method: string, path: string, body?: unknown) =>
  request(`/admin/api${path}`, { method, token, body });
const visit = (
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
  env?: object,
) => request(`/api${path}`, { method, body, headers, ...(env && { env }) });

const saveSettings = (settings: Partial<SiteSettings>) =>
  admin('PUT', '/site/settings', { title: 'x', turnstileSiteKey: 'anahtar', ...settings });

async function publish(fields: object = {}): Promise<string> {
  const { body } = await admin('POST', '/posts', { title: 'Yazı', status: 'published', ...fields });
  return z.object({ id: z.string() }).parse(body).id;
}
const commentOn = (
  postId: string,
  fields: object = {},
  headers: Record<string, string> = { 'CF-Connecting-IP': crypto.randomUUID() },
) =>
  visit(
    'POST',
    '/comments',
    { postId, authorName: 'Ayşe', content: 'Merhaba', turnstileToken: 'gecerli', ...fields },
    headers,
  );
const created = (response: { body: unknown }) =>
  z.object({ id: z.string(), editKey: z.string() }).parse(response.body);
const list = async (status: string) =>
  z
    .object({ items: z.array(z.record(z.string(), z.unknown())) })
    .parse((await admin('GET', `/comments?status=${status}`)).body).items;
const hit = async (postId: string, since = '') =>
  (await visit('POST', '/hit', { postId, since })).body;
const statsOf = (postId: string) =>
  db.prepare('SELECT * FROM post_stats WHERE post_id = ?').bind(postId).first();

describe('yanıt başlıkları', () => {
  it('başarılı ve hatalı yanıtta içerik türü tahmini ve başka siteden okuma engellenir', async () => {
    const post = await publish();
    const responses = [
      await visit('POST', '/hit', { postId: post }),
      await visit('POST', '/hit', {}),
      await visit('GET', '/yok'),
    ];
    expect(responses.map(({ status }) => status)).toEqual([200, 422, 404]);
    for (const { headers } of responses) {
      expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    }
  });
});

describe('yorum', () => {
  it('onaylanınca görünür, sayaç güncellenir', async () => {
    const post = await publish();
    const { id } = created(await commentOn(post));
    expect(await list('pending')).toMatchObject([{ id, postTitle: 'Yazı', authorName: 'Ayşe' }]);

    expect((await admin('PATCH', `/comments/${id}`, { status: 'approved' })).status).toBe(204);
    const response = z
      .object({ newComments: z.array(z.record(z.string(), z.unknown())) })
      .parse(await hit(post));
    expect(response.newComments).toMatchObject([{ id, content: 'Merhaba' }]);
    expect(Object.keys(response.newComments[0] ?? {}).sort()).toEqual(
      ['approvedAt', 'authorName', 'content', 'createdAt', 'id', 'parentId', 'postId'].sort(),
    );
    const since = String(response.newComments[0]?.['approvedAt']);
    expect(await hit(post, since)).toMatchObject({ newComments: [] });
    expect(await statsOf(post)).toMatchObject({ comments_approved: 1 });

    await admin('PATCH', `/comments/${id}`, { status: 'spam' });
    expect(await statsOf(post)).toMatchObject({ comments_approved: 0 });
    expect(await hit(post, '2020-01-01T00:00:00.000Z')).toMatchObject({ newComments: [] });
    expect((await admin('DELETE', `/comments/${id}`)).status).toBe(204);
    expect(await list('spam')).toEqual([]);
  });

  it('metin olduğu gibi saklanır; ad tek satıra indirilir', async () => {
    const post = await publish();
    await commentOn(post, { authorName: ' A‮\n B ', content: '<b>x</b>\r\n\u0007y' });
    expect(await list('pending')).toMatchObject([{ authorName: 'A B', content: '<b>x</b>\ny' }]);
  });

  it.each([
    [{ turnstileToken: 'sahte' }, 403],
    [{ turnstileToken: '' }, 422],
    [{ content: '   ' }, 422],
    [{ content: 'x'.repeat(3001) }, 422],
    [{ authorName: '​' }, 422],
    [{ parentId: 'yok' }, 422],
    [{ postId: 'yok' }, 404],
  ])('geçersiz gönderimi reddeder: %j', async (fields, status) => {
    const post = await publish();
    expect((await commentOn(post, fields)).status).toBe(status);
    expect(await list('pending')).toEqual([]);
  });

  it('başka siteden ve aşırı büyük isteği reddeder', async () => {
    const post = await publish();
    const response = await commentOn(post, {}, { 'Sec-Fetch-Site': 'cross-site' });
    expect(response.status).toBe(403);
    expect((await commentOn(post, { content: 'x'.repeat(70_000) })).status).toBe(413);
    expect(verified).toEqual([]);
  });

  it('kapalıysa reddeder', async () => {
    const closed = await publish({ commentsEnabled: false });
    expect((await commentOn(closed)).status).toBe(403);
    const draft = await publish({ status: 'draft' });
    expect((await commentOn(draft)).status).toBe(404);
    const page = await publish({ type: 'page', title: 'Sayfa' });
    expect((await commentOn(page)).status).toBe(403);
    const openPage = await publish({ type: 'page', title: 'Açık', commentsEnabled: true });
    expect((await commentOn(openPage)).status).toBe(201);

    await saveSettings({ commentsCloseAfterDays: 7 });
    const old = await publish({ title: 'Eski', publishedAt: '2020-01-01T00:00:00Z' });
    expect((await commentOn(old)).status).toBe(403);
    const post = await publish({ title: 'Yeni' });
    expect((await commentOn(post)).status).toBe(201);

    await saveSettings({ commentsEnabled: false });
    expect((await commentOn(post)).status).toBe(403);
    expect(verified).toHaveLength(2);
  });

  it('bot koruması kurulmamışsa kapalıdır', async () => {
    const post = await publish();
    const body = { postId: post, turnstileToken: 'gecerli' };
    const env = { ...appEnv, TURNSTILE_SECRET: undefined };
    expect((await visit('POST', '/like', body, {}, env)).status).toBe(403);
    const { body: response } = await visit('POST', '/hit', { postId: post }, {}, env);
    expect(response).toMatchObject({ commentsEnabled: false, likesEnabled: false });
    await saveSettings({ turnstileSiteKey: '' });
    expect((await commentOn(post)).status).toBe(403);
  });

  it('kısa sürede çok yorumu engeller', async () => {
    const post = await publish();
    const send = (ip: string) => commentOn(post, {}, { 'CF-Connecting-IP': ip });
    const results = await Promise.all([1, 2, 3, 4].map(() => send('1.1.1.1')));
    expect(results.map(({ status }) => status).sort()).toEqual([201, 201, 201, 429]);
    expect((await send('2.2.2.2')).status).toBe(201);
    const { results: rows } = await db.prepare('SELECT * FROM comments').all();
    expect(JSON.stringify(rows)).not.toContain('1.1.1.1');
  });

  it('yasaklı kelime içereni bildirmeden ayırır', async () => {
    await saveSettings({ blockedWords: ['KUMAR'] });
    const post = await publish();
    expect((await commentOn(post, { content: 'bedava Kumarhane!' })).status).toBe(201);
    expect(await list('pending')).toEqual([]);
    expect(await list('spam')).toHaveLength(1);
  });

  it('yanıt tek seviyedir, yanıtlanan yorum silinemez', async () => {
    const post = await publish();
    const parent = created(await commentOn(post));
    expect((await commentOn(post, { parentId: parent.id })).status).toBe(422);
    await admin('PATCH', `/comments/${parent.id}`, { status: 'approved' });
    const reply = created(await commentOn(post, { parentId: parent.id }));
    await admin('PATCH', `/comments/${reply.id}`, { status: 'approved' });
    expect((await commentOn(post, { parentId: reply.id })).status).toBe(422);
    const other = await publish({ title: 'Başka' });
    expect((await commentOn(other, { parentId: parent.id })).status).toBe(422);
    expect((await admin('DELETE', `/comments/${parent.id}`)).status).toBe(409);
    expect(await statsOf(post)).toMatchObject({ comments_approved: 2 });
  });

  it('yazarı 15 dakika içinde düzeltip silebilir', async () => {
    const post = await publish();
    const { id, editKey } = created(await commentOn(post));
    await admin('PATCH', `/comments/${id}`, { status: 'approved' });
    const path = `/comments/${id}`;
    const edit = (key: string) =>
      visit('PATCH', path, { content: 'Düzeltildi' }, { 'X-Edit-Key': key });
    expect((await edit('yanlis')).status).toBe(403);
    expect((await visit('PATCH', path, { content: 'x' })).status).toBe(403);
    expect((await edit(editKey)).status).toBe(204);
    expect(await list('pending')).toMatchObject([{ content: 'Düzeltildi' }]);
    expect(await statsOf(post)).toMatchObject({ comments_approved: 0 });

    await db
      .prepare('UPDATE comments SET created_at = ?')
      .bind(new Date(Date.now() - 16 * 60_000).toISOString())
      .run();
    expect((await edit(editKey)).status).toBe(403);
    expect((await visit('DELETE', path, undefined, { 'X-Edit-Key': editKey })).status).toBe(403);

    const second = created(await commentOn(post));
    const remove = (key: string) =>
      visit('DELETE', `/comments/${second.id}`, undefined, { 'X-Edit-Key': key });
    expect((await remove(editKey)).status).toBe(403);
    expect((await remove(second.editKey)).status).toBe(204);
  });

  it('sahibine e-posta gider; gönderilemese de yorum kaydedilir', async () => {
    const post = await publish();
    const send = vi.fn(async () => {
      throw new Error('kota');
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const env = { ...appEnv, MAILER: { send }, MAIL_FROM: 'blog@example.com' };
    const context = createExecutionContext();
    const service = createInteractions(env, (task) => context.waitUntil(task));
    await service.comment(
      {
        postId: post,
        parentId: null,
        authorName: 'Ali',
        content: 'Selam',
        turnstileToken: 'gecerli',
      },
      'ip',
    );
    await waitOnExecutionContext(context);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: OWNER_EMAIL, subject: 'Yeni yorum: Yazı' }),
    );
    expect(await list('pending')).toHaveLength(1);
  });
});

describe('beğeni', () => {
  it('aynı ziyaretçi bir kez sayılır', async () => {
    const post = await publish();
    const like = (ip: string, turnstileToken = 'gecerli') =>
      visit('POST', '/like', { postId: post, turnstileToken }, { 'CF-Connecting-IP': ip });
    expect(await like('1.1.1.1')).toMatchObject({ status: 200, body: { likes: 1 } });
    expect(await like('1.1.1.1')).toMatchObject({ body: { likes: 1 } });
    expect(await like('2.2.2.2')).toMatchObject({ body: { likes: 2 } });
    expect((await like('3.3.3.3', 'sahte')).status).toBe(403);
    expect(await hit(post)).toMatchObject({ likes: 2, likesEnabled: true });
  });
});

describe('okunma', () => {
  it('yanıt önbelleklenir, D1 her ziyarette yazılmaz', async () => {
    const post = await publish();
    expect(await hit(post)).toMatchObject({ likes: 0, commentsEnabled: true, newComments: [] });
    await db.prepare('DELETE FROM posts').run();
    expect(await hit(post)).toMatchObject({ likes: 0 });
    expect((await visit('POST', '/hit', { postId: 'yok' })).status).toBe(404);
  });

  it('istatistiğe kişisel bilgi yazmaz, botu saymaz', async () => {
    const post = await publish();
    const points: AnalyticsEngineDataPoint[] = [];
    const env = {
      ...appEnv,
      ANALYTICS: { writeDataPoint: (p: AnalyticsEngineDataPoint) => points.push(p) },
    };
    const send = (agent: string, referrer = 'google.com') =>
      visit(
        'POST',
        '/hit',
        { postId: post, referrer },
        { 'User-Agent': agent, 'CF-IPCountry': 'TR', 'CF-Connecting-IP': '9.9.9.9' },
        env,
      );
    await send('Mozilla (iPhone; Mobile)');
    await send('Mozilla (Windows)', '<script>');
    await send('Googlebot/2.1');
    expect(points).toEqual([
      { indexes: [post], blobs: [post, 'google.com', 'TR', 'mobile'], doubles: [1] },
      { indexes: [post], blobs: [post, '', 'TR', 'desktop'], doubles: [1] },
    ]);
  });
});
