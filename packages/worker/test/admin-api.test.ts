import { beforeEach, describe, expect, it } from 'vitest';
import {
  db,
  otherKeys,
  OWNER_EMAIL,
  POLICY_AUD,
  request,
  resetDatabase,
  signToken,
  TEAM_DOMAIN,
  type TokenOptions,
} from './helpers.ts';

const ME = '/admin/api/me';
const POSTS = '/admin/api/posts';

beforeEach(resetDatabase);

const errorCode = (code: string) => ({ error: { code } });

describe('Access doğrulaması', () => {
  it('geçerli oturumu kabul eder', async () => {
    const response = await request(ME, { token: await signToken(OWNER_EMAIL) });
    expect(response).toMatchObject({ status: 200, body: { email: OWNER_EMAIL } });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('e-postada harf büyüklüğünü önemsemez', async () => {
    const { status } = await request(ME, { token: await signToken('Sahip@Example.com') });
    expect(status).toBe(200);
  });

  it('başlık yoksa reddeder', async () => {
    expect(await request(ME)).toMatchObject({ status: 401, body: errorCode('unauthorized') });
  });

  it.each<[string, TokenOptions]>([
    ['geçersiz imza', { key: otherKeys.privateKey }],
    ['yanlış aud', { audience: 'baska' }],
    ['yanlış iss', { issuer: 'https://kotu.cloudflareaccess.com' }],
    ['süresi dolmuş', { expiresAt: Math.floor(Date.now() / 1000) - 30 }],
    ['e-postasız servis token', { claims: { common_name: 'servis' } }],
  ])('%s reddedilir', async (_name, options) => {
    const token = await signToken(OWNER_EMAIL, options);
    expect(await request(ME, { token })).toMatchObject({ status: 401 });
  });

  it.each(['bozuk', 'a.b.c'])('"%s" token reddedilir', async (token) => {
    expect((await request(ME, { token })).status).toBe(401);
  });

  it('imzasız (alg: none) token reddedilir', async () => {
    const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
    const payload = { email: OWNER_EMAIL, iss: TEAM_DOMAIN, aud: POLICY_AUD, exp: 9e9 };
    const token = `${encode({ alg: 'none' })}.${encode(payload)}.`;
    expect((await request(ME, { token })).status).toBe(401);
  });

  it('sahibi dışındaki geçerli oturumu reddeder', async () => {
    const token = await signToken('yabanci@example.com');
    expect(await request(ME, { token })).toMatchObject({
      status: 403,
      body: errorCode('forbidden'),
    });
  });

  it.each([
    { DB: db, POLICY_AUD, OWNER_EMAIL },
    { DB: db, TEAM_DOMAIN, OWNER_EMAIL },
    { DB: db, TEAM_DOMAIN, POLICY_AUD },
    { DB: db, TEAM_DOMAIN: '', POLICY_AUD: '', OWNER_EMAIL: '' },
  ])('yapılandırma eksikse kilitlidir (%#)', async (env) => {
    const token = await signToken(OWNER_EMAIL);
    expect(await request(ME, { token, env })).toMatchObject({
      status: 503,
      body: errorCode('unavailable'),
    });
  });

  it.each([
    POSTS,
    `${POSTS}/x`,
    '/admin/api/terms',
    '/admin/api/site/data',
    '/admin/api/site/posts',
    '/admin/api/site/settings',
    '/admin/api/media/files/x',
    '/admin/api/deploy/base',
    '/admin/api/olmayan',
  ])('%s oturumsuz kapalıdır', async (path) => {
    expect((await request(path)).status).toBe(401);
  });
});

describe('yazma istekleri', () => {
  it('başka siteden geleni geçerli oturumla bile reddeder', async () => {
    const token = await signToken(OWNER_EMAIL);
    const send = (site: string) =>
      request(POSTS, {
        method: 'POST',
        token,
        body: { title: 'x' },
        headers: { 'Sec-Fetch-Site': site },
      });
    expect((await send('cross-site')).status).toBe(403);
    expect((await send('same-site')).status).toBe(403);
    expect((await send('same-origin')).status).toBe(201);
  });

  it.each([
    ['POST', '/admin/api/terms'],
    ['PUT', '/admin/api/terms/order'],
    ['PUT', '/admin/api/site/settings'],
    ['POST', '/admin/api/media'],
    ['PUT', '/admin/api/media/files/x'],
    ['DELETE', '/admin/api/media/x'],
    ['POST', '/admin/api/deploy/session'],
    ['POST', '/admin/api/deploy/upload'],
    ['POST', '/admin/api/deploy/finalize'],
    ['PUT', '/admin/api/deploy/manifests/x'],
  ])('%s %s oturumsuz kapalıdır', async (method, path) => {
    expect((await request(path, { method })).status).toBe(401);
  });
});

describe('yazı API', () => {
  let token: string;
  beforeEach(async () => {
    token = await signToken(OWNER_EMAIL);
  });

  it('oluşturma, düzenleme, çakışma, sürümler ve çöp kutusu', async () => {
    const created = await request(POSTS, { method: 'POST', token, body: { title: 'Işık' } });
    expect(created).toMatchObject({ status: 201, body: { slug: 'isik', version: 1 } });
    const { id } = created.body as { id: string };
    const url = `${POSTS}/${id}`;

    const body = { version: 1, title: 'Yeni', status: 'published' };
    expect(await request(url, { method: 'PUT', token, body })).toMatchObject({
      status: 200,
      body: { version: 2, status: 'published' },
    });
    expect(await request(url, { method: 'PUT', token, body })).toMatchObject({
      status: 409,
      body: errorCode('conflict'),
    });
    expect(await request(`${url}/revisions`, { token })).toMatchObject({
      body: { items: [{ title: 'Işık' }] },
    });
    expect(await request(`${url}?version=2`, { method: 'DELETE', token })).toMatchObject({
      body: { status: 'trashed', version: 3 },
    });
    expect(await request(`${POSTS}?status=trashed`, { token })).toMatchObject({
      body: { items: [{ id }], nextCursor: null },
    });
  });

  it('geçersiz girdiyi alan adıyla bildirir', async () => {
    expect(
      await request(POSTS, { method: 'POST', token, body: { title: '', slug: 'Büyük Harf' } }),
    ).toMatchObject({
      status: 422,
      body: {
        error: {
          code: 'validation',
          issues: [{ path: 'slug' }, { path: 'title' }],
        },
      },
    });
    expect((await request(`${POSTS}?limit=1000`, { token })).status).toBe(422);
    expect((await request(`${POSTS}?cursor=x`, { token })).status).toBe(422);
    expect((await request(POSTS, { method: 'POST', token, body: '{bozuk' })).status).toBe(400);
  });

  it('olmayan kayıt ve adres 404 döner', async () => {
    expect((await request(`${POSTS}/yok`, { token })).status).toBe(404);
    expect((await request('/admin/api/olmayan', { token })).status).toBe(404);
    expect((await request('/api/olmayan')).status).toBe(404);
  });
});
