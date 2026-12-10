import { createdWebhookSchema } from '@cfblog/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { D1Webhooks } from '../src/adapters/d1-webhooks.ts';
import { HttpWebhookSender, WebhookNotifier } from '../src/adapters/webhook-sender.ts';
import { bucket, db, OWNER_EMAIL, request, resetDatabase, signToken } from './helpers.ts';

let token: string;
beforeEach(async () => {
  await resetDatabase();
  await bucket.delete('themes/gol/1.0.0/package.zip');
  token = await signToken(OWNER_EMAIL);
});
afterEach(() => vi.unstubAllGlobals());

const send = (method: string, path: string, body?: unknown) =>
  request(`/admin/api${path}`, { method, token, body });
const manifest = { name: 'gol', version: '1.0.0', engine: '^0.1.0', type: 'theme' };
const FILE = '/packages/gol/1.0.0/file';

describe('paketler', () => {
  it('girişsiz erişilemez', async () => {
    expect((await request('/admin/api/packages')).status).toBe(401);
    expect((await request('/admin/api/webhooks')).status).toBe(401);
  });

  it('yüklenir, listelenir, indirilir ve silinir', async () => {
    expect((await send('POST', '/packages', manifest)).status).toBe(422);
    expect((await send('PUT', FILE, 'zip')).status).toBe(204);
    expect((await send('POST', '/packages', manifest)).status).toBe(201);
    expect(await send('GET', '/packages')).toMatchObject({ body: { items: [{ manifest }] } });
    expect(await send('GET', FILE)).toMatchObject({ status: 200, body: 'zip' });
    expect((await send('DELETE', '/packages/gol/1.0.0')).status).toBe(204);
    expect((await send('GET', FILE)).status).toBe(404);
    expect((await send('DELETE', '/packages/gol/1.0.0')).status).toBe(404);
  });

  it('yüklü sürümün üzerine yazmaz', async () => {
    await send('PUT', FILE, 'ilk');
    await send('POST', '/packages', manifest);
    expect((await send('PUT', FILE, 'ikinci')).status).toBe(409);
    expect(await send('GET', FILE)).toMatchObject({ body: 'ilk' });
  });

  it('kullanımdaki paketi silmez', async () => {
    await send('PUT', FILE, 'zip');
    await send('POST', '/packages', manifest);
    const theme = { name: 'gol', version: '1.0.0' };
    expect((await send('PUT', '/site/settings', { theme })).status).toBe(200);
    expect((await send('DELETE', '/packages/gol/1.0.0')).status).toBe(409);
  });

  it('dahili adı, uyumsuz sürümü ve geçersiz yolu reddeder', async () => {
    expect((await send('PUT', '/packages/minimal/9.0.0/file', 'zip')).status).toBe(409);
    expect((await send('PUT', '/packages/Gol..x/1.0.0/file', 'zip')).status).toBe(422);
    await send('PUT', FILE, 'zip');
    expect((await send('POST', '/packages', { ...manifest, engine: '^9.0.0' })).status).toBe(422);
  });
});

describe('webhook', () => {
  const create = async (url = 'https://ornek.com/kanca') =>
    createdWebhookSchema.parse((await send('POST', '/webhooks', { url })).body);

  it.each(['http://ornek.com', 'ftp://ornek.com', 'https://a:b@ornek.com', 'x'])(
    '%s adresini reddeder',
    async (url) => {
      expect((await send('POST', '/webhooks', { url })).status).toBe(422);
    },
  );

  it('anahtarı yalnızca oluştururken gösterir, en fazla beş tane eklenir', async () => {
    const { secret } = await create();
    const { body } = await send('GET', '/webhooks');
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(body)).not.toContain(secret);
    for (let n = 0; n < 4; n += 1) await create();
    expect((await send('POST', '/webhooks', { url: 'https://ornek.com' })).status).toBe(422);
  });

  it('bildirimi imzalar, yönlendirmeyi izlemez', async () => {
    const { id, secret } = await create();
    let call: { url: string; init: RequestInit } | undefined;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      call = { url, init };
      return new Response(null, { status: 204 });
    });
    expect((await send('POST', `/webhooks/${id}/test`)).status).toBe(204);
    expect(call).toMatchObject({ url: 'https://ornek.com/kanca', init: { redirect: 'manual' } });

    const headers = new Headers(call?.init.headers);
    const signature = headers.get('X-Cfblog-Signature')?.replace('sha256=', '') ?? '';
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const bytes = Uint8Array.from(signature.match(/../g) ?? [], (hex) => parseInt(hex, 16));
    const signed = `${headers.get('X-Cfblog-Timestamp') ?? ''}.${call?.init.body as string}`;
    const isValid = crypto.subtle.verify('HMAC', key, bytes, new TextEncoder().encode(signed));
    expect(await isValid).toBe(true);
  });

  it('bir adres başarısız olsa da diğerlerine gönderir', async () => {
    await create('https://bozuk.com');
    await create('https://saglam.com');
    const reached: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      reached.push(url);
      return new Response(null, { status: url.includes('bozuk') ? 302 : 200 });
    });
    const sender = new HttpWebhookSender({ now: () => new Date(0) });
    const notifier = new WebhookNotifier(new D1Webhooks(db), sender);
    await expect(notifier.notify({ kind: 'published', filesChanged: 1 })).rejects.toThrow();
    expect(reached.sort()).toEqual(['https://bozuk.com', 'https://saglam.com']);
  });
});
