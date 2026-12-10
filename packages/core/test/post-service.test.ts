import { beforeEach, describe, expect, it } from 'vitest';
import { createPostInputSchema, PostService } from '../src/index.ts';
import { InMemoryPostRepository } from '../src/testing/index.ts';

const input = (value: object) => createPostInputSchema.parse(value);

let now: Date;
let repo: InMemoryPostRepository;
let service: PostService;

beforeEach(() => {
  now = new Date('2026-06-01T12:00:00.000Z');
  repo = new InMemoryPostRepository();
  let id = 0;
  service = new PostService({
    reader: repo,
    writer: repo,
    clock: { now: () => now },
    ids: { next: () => `id-${(id += 1)}` },
  });
});

const advance = (minutes: number) => {
  now = new Date(now.getTime() + minutes * 60_000);
};

const scheduledAt = (publishedAt: string) =>
  service.create(input({ title: 'x', status: 'scheduled', publishedAt }));

describe('oluşturma', () => {
  it('başlıktan benzersiz slug üretir', async () => {
    expect((await service.create(input({ title: 'Işık' }))).slug).toBe('isik');
    expect((await service.create(input({ title: 'ışık' }))).slug).toBe('isik-2');
  });

  it('sayfa için sistem adreslerini kullanmaz', async () => {
    const page = await service.create(input({ title: 'Admin', type: 'page' }));
    expect(page.slug).toBe('admin-2');
    await expect(
      service.create(input({ title: 'x', type: 'page', slug: 'api' })),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('yayınlanırken tarih atar', async () => {
    const post = await service.create(input({ title: 'x', status: 'published' }));
    expect(post.publishedAt).toBe(now.toISOString());
  });

  it('dolu slug isteğini reddeder', async () => {
    await service.create(input({ title: 'x', slug: 'dolu' }));
    await expect(service.create(input({ title: 'y', slug: 'dolu' }))).rejects.toMatchObject({
      code: 'conflict',
    });
  });
});

describe('durum geçişleri', () => {
  it.each([null, '2026-05-01T00:00:00.000Z'])('%s tarihine zamanlamayı reddeder', async (date) => {
    const post = await service.create(input({ title: 'x' }));
    await expect(
      service.update(post.id, { version: 1, status: 'scheduled', publishedAt: date }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('zamanlanmış yazı hemen yayınlanınca tarihi şimdiye çeker', async () => {
    const post = await scheduledAt('2026-07-01T00:00:00.000Z');
    const published = await service.update(post.id, { version: 1, status: 'published' });
    expect(published.publishedAt).toBe(now.toISOString());
  });

  it('süresi geçmiş zamanlanmış yazı düzenlenebilir', async () => {
    const post = await scheduledAt('2026-06-01T13:00:00.000Z');
    advance(120);
    const edited = await service.update(post.id, { version: 1, title: 'y' });
    expect(edited.title).toBe('y');
  });

  it('çöpten doğrudan yayınlanamaz', async () => {
    const post = await service.create(input({ title: 'x' }));
    await service.trash(post.id, 1);
    await expect(
      service.update(post.id, { version: 2, status: 'published' }),
    ).rejects.toMatchObject({ code: 'validation' });
  });
});

describe('güncelleme', () => {
  it('eski sürümle kaydı reddeder', async () => {
    const post = await service.create(input({ title: 'x' }));
    await service.update(post.id, { version: 1, title: 'y' });
    await expect(service.update(post.id, { version: 1, title: 'z' })).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('yayınlanmış yazının slug değişiminde 301 oluşturur, taslakta oluşturmaz', async () => {
    const draft = await service.create(input({ title: 'taslak' }));
    await service.update(draft.id, { version: 1, slug: 'taslak-yeni' });
    expect(repo.redirects).toEqual([]);

    const post = await service.create(input({ title: 'eski', status: 'published' }));
    await service.update(post.id, { version: 1, slug: 'yeni' });
    expect(repo.redirects).toEqual([{ fromPath: '/blog/eski/', toPath: '/blog/yeni/', code: 301 }]);
  });

  it('sürüm geçmişini en sık 10 dakikada bir, önceki içerikle kaydeder', async () => {
    const contents = async (id: string) =>
      (await service.listRevisions(id)).map((r) => r.contentMd);
    const post = await service.create(input({ title: 'x', contentMd: 'bir' }));
    await service.update(post.id, { version: 1, contentMd: 'iki' });
    advance(1);
    await service.update(post.id, { version: 2, contentMd: 'üç' });
    expect(await contents(post.id)).toEqual(['bir']);
    advance(10);
    await service.update(post.id, { version: 3, contentMd: 'dört' });
    expect(await contents(post.id)).toEqual(['üç', 'bir']);
  });
});
