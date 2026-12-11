import { postSchema, siteDataSchema } from '@cfblog/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { appEnv, bucket, OWNER_EMAIL, request, resetDatabase, signToken } from './helpers.ts';

let token: string;
beforeEach(async () => {
  await resetDatabase();
  token = await signToken(OWNER_EMAIL);
});

const send = (method: string, path: string, body?: unknown, headers?: Record<string, string>) =>
  request(`/admin/api${path}`, { method, token, body, ...(headers && { headers }) });
const idOf = (response: { body: unknown }) => z.object({ id: z.string() }).parse(response.body).id;

describe('terimler', () => {
  it('oluşturur, düzenler ve siler', async () => {
    const created = await send('POST', '/terms', { taxonomy: 'category', name: 'Işık Ölçümü' });
    expect(created).toMatchObject({ status: 201, body: { slug: 'isik-olcumu', parentId: null } });
    const id = idOf(created);
    expect(await send('PUT', `/terms/${id}`, { name: 'Yeni' })).toMatchObject({
      body: { name: 'Yeni', slug: 'isik-olcumu' },
    });
    expect((await send('DELETE', `/terms/${id}`)).status).toBe(204);
    expect((await send('DELETE', `/terms/${id}`)).status).toBe(404);
  });

  it('kategorileri verilen sırada listeler, yenisini sona ekler', async () => {
    const create = async (name: string) =>
      idOf(await send('POST', '/terms', { taxonomy: 'category', name }));
    const [a, b] = [await create('A'), await create('B')];
    expect((await send('PUT', '/terms/order', { ids: [b, a] })).status).toBe(204);
    const c = await create('Aa');
    const { items } = (await send('GET', '/terms')).body as { items: { id: string }[] };
    expect(items.map(({ id }) => id)).toEqual([b, a, c]);
    expect((await send('PUT', '/terms/order', { ids: [] })).status).toBe(422);
  });

  it('aynı adresi ve döngüsel üst kategoriyi reddeder', async () => {
    const a = idOf(await send('POST', '/terms', { taxonomy: 'category', name: 'A' }));
    const b = idOf(await send('POST', '/terms', { taxonomy: 'category', name: 'B', parentId: a }));
    expect((await send('POST', '/terms', { taxonomy: 'category', name: 'a' })).status).toBe(409);
    expect((await send('POST', '/terms', { taxonomy: 'tag', name: 'A' })).status).toBe(201);
    expect((await send('PUT', `/terms/${a}`, { parentId: b })).status).toBe(422);
    expect((await send('PUT', `/terms/${a}`, { parentId: 'yok' })).status).toBe(422);
  });
});

describe('ayarlar', () => {
  it('kaydedilen ayarı geri verir', async () => {
    const body = { title: 'Blogum', baseUrl: 'https://ornek.com/yol' };
    expect((await send('PUT', '/site/settings', body)).status).toBe(200);
    expect(await send('GET', '/site/settings')).toMatchObject({
      body: { title: 'Blogum', baseUrl: 'https://ornek.com', mediaBaseUrl: '' },
    });
  });

  it.each([{ title: '' }, { timeZone: 'Ay/Krater' }, { mediaBaseUrl: 'javascript:alert(1)' }])(
    'geçersiz ayarı reddeder (%#)',
    async (body) => {
      expect((await send('PUT', '/site/settings', body)).status).toBe(422);
    },
  );
});

describe('derleme verisi', () => {
  it('yayındaki yazıların hepsini, şemaya uygun ve sayfalı verir', async () => {
    const term = idOf(await send('POST', '/terms', { taxonomy: 'tag', name: 'Etiket' }));
    await send('POST', '/posts', { title: 'Taslak' });
    for (let n = 0; n < 23; n += 1) {
      await send('POST', '/posts', {
        title: `Yazı "${n}" \\ ğ`,
        contentMd: 'a\n\n"b" \\ 😀',
        status: 'published',
        commentsEnabled: n === 0 ? false : null,
        meta: { n },
        termIds: [term],
      });
    }
    const pageSchema = z.object({ items: z.array(postSchema), next: z.string().nullable() });
    const first = pageSchema.parse((await send('GET', '/site/posts')).body);
    expect(first.items).toHaveLength(20);
    const second = pageSchema.parse(
      (await send('GET', `/site/posts?after=${first.next ?? ''}`)).body,
    );
    const all = [...first.items, ...second.items];
    expect(new Set(all.map(({ title }) => title)).size).toBe(23);
    expect(second.next).toBeNull();
    expect(all.filter((post) => post.commentsEnabled === false)).toHaveLength(1);
    expect(all[0]).toMatchObject({ contentMd: 'a\n\n"b" \\ 😀', termIds: [term] });
  });

  it('site verisi şemaya uyar', async () => {
    await send('POST', '/terms', { taxonomy: 'tag', name: 'Etiket' });
    const { body } = await send('GET', '/site/data');
    expect(siteDataSchema.parse(body)).toMatchObject({ terms: [{ name: 'Etiket' }], media: [] });
  });
});

describe('medya', () => {
  const WEBP = { 'Content-Type': 'image/webp' };
  const baseKey = () => `media/2026/12/${crypto.randomUUID()}`;

  it('yükler, kaydeder, sunar ve siler', async () => {
    const key = baseKey();
    const input = { baseKey: key, variants: [{ width: 480, height: 270 }], alt: 'Kedi' };
    expect((await send('POST', '/media', input)).status).toBe(422);

    expect((await send('PUT', `/media/files/${key}-480.webp`, 'resim', WEBP)).status).toBe(204);
    expect((await send('PUT', `/media/files/${key}-480.webp`, 'baska', WEBP)).status).toBe(409);
    const id = idOf(await send('POST', '/media', input));
    expect(siteDataSchema.parse((await send('GET', '/site/data')).body).media).toMatchObject([
      { id, baseKey: key, width: 480, alt: 'Kedi' },
    ]);
    const file = await send('GET', `/media/files/${key}-480.webp`);
    expect(file.body).toBe('resim');
    expect(file.headers.get('Content-Type')).toBe('image/webp');

    expect(await send('PATCH', `/media/${id}`, { alt: 'Yeni' })).toMatchObject({
      body: { alt: 'Yeni' },
    });
    // Herkese açık depo yalnızca görselleri tutar.
    expect(await bucket.head(`${key}-480.webp`)).toBeNull();
    expect(await appEnv.MEDIA.head(`${key}-480.webp`)).not.toBeNull();
    expect((await send('DELETE', `/media/${id}`)).status).toBe(204);
    expect(await appEnv.MEDIA.head(`${key}-480.webp`)).toBeNull();
  });

  it('kapağın JPEG kopyasını da saklar ve siler', async () => {
    const key = baseKey();
    const variants = [{ width: 1200, height: 630 }];
    const input = { baseKey: key, variants, alt: '', fallback: 'jpg' };
    await send('PUT', `/media/files/${key}-1200.webp`, 'webp', WEBP);
    expect((await send('POST', '/media', input)).status).toBe(422);
    expect((await send('PUT', `/media/files/${key}-1200.jpg`, 'jpg', WEBP)).status).toBe(422);
    const jpeg = { 'Content-Type': 'image/jpeg' };
    expect((await send('PUT', `/media/files/${key}-1200.jpg`, 'jpg', jpeg)).status).toBe(204);
    const created = await send('POST', '/media', input);
    expect(created.body).toMatchObject({ fallback: 'jpg' });
    expect(siteDataSchema.parse((await send('GET', '/site/data')).body).media[0]?.fallback).toBe(
      'jpg',
    );
    const stored = await appEnv.MEDIA.head(`${key}-1200.jpg`);
    expect(stored?.httpMetadata?.contentType).toBe('image/jpeg');
    await send('DELETE', `/media/${idOf(created)}`);
    expect(await appEnv.MEDIA.head(`${key}-1200.jpg`)).toBeNull();
  });

  it('başka yola ve türe yazdırmaz', async () => {
    const put = (path: string, headers = WEBP) =>
      send('PUT', `/media/files/${path}`, 'x', headers).then(({ status }) => status);
    expect(await put('system/release.json')).toBe(422);
    expect(await put(`${baseKey()}-480.svg`)).toBe(422);
    expect(await put(`${baseKey()}/..%2f..%2fsystem-480.webp`)).toBe(422);
    expect(await put(`${baseKey()}-480.webp`, { 'Content-Type': 'image/svg+xml' })).toBe(422);
    expect(await bucket.head('system/release.json')).toBeNull();
  });
});
