import type { Post, UpdatePostInput } from '@cfblog/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client.ts';
import { AUTOSAVE_MS, type DraftForm, DraftSession } from '../src/post/draft-session.ts';

const POST: Post = {
  id: 'p1',
  type: 'post',
  slug: 'yazi',
  title: 'Yazı',
  excerpt: '',
  contentMd: 'ilk',
  coverMediaId: null,
  status: 'draft',
  publishedAt: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
  version: 1,
  commentsEnabled: null,
  likesEnabled: null,
  meta: {},
  termIds: [],
};

/** Sürümü denetleyen küçük bir sunucu taklidi. */
function setup(overrides: Partial<Post> = {}) {
  let server: Post = { ...POST, ...overrides };
  const updates: UpdatePostInput[] = [];
  const backups = new Map<string, DraftForm>();
  const control = { fail: null as Error | null, wait: null as Promise<void> | null };
  const open = () =>
    new DraftSession(server, {
      load: async () => server,
      update: async (_id, input) => {
        updates.push(input);
        await control.wait;
        if (control.fail) throw control.fail;
        if (input.version !== server.version) throw new ApiError('değişmiş', 'conflict');
        const { version, ...changes } = input;
        server = { ...server, ...(changes as Partial<Post>), version: version + 1 };
        return server;
      },
      backup: {
        read: (id) => backups.get(id) ?? null,
        write: (id, form) => void backups.set(id, form),
        clear: (id) => void backups.delete(id),
      },
    });
  const changeElsewhere = () => {
    server = { ...server, title: 'Başka', version: server.version + 1 };
  };
  return { open, updates, backups, control, changeElsewhere };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('DraftSession', () => {
  it('seriyi diğer meta verilerine dokunmadan kaydeder', async () => {
    const { open, updates } = setup({ meta: { baska: 1 } });
    const session = open();
    session.edit({ series: { name: 'Ağ', part: 2 } });
    await session.save();
    expect(updates[0]?.meta).toEqual({ baska: 1, series: { name: 'Ağ', part: 2 } });
    expect(session.getSnapshot().state).toBe('saved');
    session.edit({ series: null });
    await session.save();
    expect(updates[1]?.meta).toEqual({ baska: 1 });
  });

  it('taslağı en sık 30 saniyede bir kaydeder', async () => {
    const { open, updates } = setup();
    const session = open();
    for (let n = 0; n < 59; n += 1) {
      session.edit({ contentMd: `metin ${n}` });
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(updates).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS);
    expect(updates).toHaveLength(2);
    expect(session.getSnapshot()).toMatchObject({ state: 'saved', post: { version: 3 } });
  });

  it('yayındaki yazıyı kendiliğinden kaydetmez, yalnızca yedekler', async () => {
    const { open, updates, backups } = setup({ status: 'published' });
    const session = open();
    session.edit({ contentMd: 'yarım' });
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS * 2);
    session.close();
    await vi.runAllTimersAsync();
    expect(updates).toEqual([]);
    expect(backups.get('p1')).toMatchObject({ contentMd: 'yarım' });
    expect(open().recovered).toMatchObject({ contentMd: 'yarım' });
  });

  it('kayıt sürerken yazılanı kaybetmez', async () => {
    const { open, updates, control } = setup();
    let release: () => void = () => undefined;
    control.wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    const session = open();
    session.edit({ contentMd: 'bir' });
    const first = session.save();
    session.edit({ contentMd: 'iki' });
    const second = session.save();
    release();
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(updates.map(({ contentMd, version }) => [contentMd, version])).toEqual([
      ['bir', 1],
      ['iki', 2],
    ]);
    expect(session.getSnapshot()).toMatchObject({ state: 'saved', form: { contentMd: 'iki' } });
  });

  it('başka sekmede değişen yazının üzerine yazmaz', async () => {
    const { open, updates, backups, changeElsewhere } = setup();
    const session = open();
    changeElsewhere();
    session.edit({ contentMd: 'benim' });
    expect(await session.save()).toBe(false);
    expect(session.getSnapshot().state).toBe('conflict');
    session.edit({ contentMd: 'benim 2' });
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS * 2);
    expect(await session.save()).toBe(false);
    expect(updates).toHaveLength(1);
    session.close();
    expect(backups.get('p1')).toMatchObject({ contentMd: 'benim 2' });
  });

  it('dolu adres çakışma sayılmaz, düzeltilip kaydedilebilir', async () => {
    const { open, control } = setup();
    const session = open();
    control.fail = new ApiError('Bu adres kullanılıyor.', 'conflict');
    session.edit({ slug: 'dolu' });
    expect(await session.save()).toBe(false);
    expect(session.getSnapshot()).toMatchObject({
      state: 'error',
      error: 'Bu adres kullanılıyor.',
    });
    control.fail = null;
    session.edit({ slug: 'bos' });
    expect(await session.save()).toBe(true);
  });

  it('değişiklik yoksa istek göndermez; durum değişirse gönderir', async () => {
    const { open, updates } = setup();
    const session = open();
    expect(await session.save()).toBe(true);
    expect(updates).toEqual([]);
    expect(await session.save({ status: 'published' })).toBe(true);
    expect(updates).toMatchObject([{ status: 'published' }]);
  });

  it('taslaktan çıkılırken kaydeder', async () => {
    const { open, updates, backups } = setup();
    const session = open();
    session.edit({ title: 'Son' });
    session.close();
    await vi.runAllTimersAsync();
    expect(updates).toMatchObject([{ title: 'Son' }]);
    expect(backups.size).toBe(0);
  });
});
