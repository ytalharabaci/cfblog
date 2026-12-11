import type { PostDraft, PostRevision } from '../entities/post.ts';
import type { Redirect } from '../entities/redirect.ts';
import type { PostReader, PostWriter } from '../ports/post.ts';

export interface ContractTarget {
  readonly repo: PostReader & PostWriter;
  readonly listRedirects: () => Promise<readonly Redirect[]>;
}

/** Test çerçevesinden bağımsız kalsın diye gereken işlevler dışarıdan verilir. */
export interface ContractHarness {
  readonly describe: (name: string, body: () => void) => void;
  readonly it: (name: string, body: () => Promise<void>) => void;
  readonly equal: (actual: unknown, expected: unknown) => void;
  readonly rejects: (promise: Promise<unknown>, errorName: string) => Promise<void>;
}

export const CONTRACT_TERMS = ['term-1', 'term-2'] as const;

export function makeDraft(overrides: Partial<PostDraft> = {}): PostDraft {
  return {
    id: 'post-1',
    type: 'post',
    slug: 'merhaba-dunya',
    title: 'Merhaba dünya',
    excerpt: '',
    contentMd: '# Merhaba\n\nİçerik.',
    coverMediaId: null,
    status: 'draft',
    publishedAt: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
    commentsEnabled: null,
    likesEnabled: null,
    meta: {},
    termIds: [],
    ...overrides,
  };
}

function makeRevision(overrides: Partial<PostRevision> = {}): PostRevision {
  return {
    id: 'rev-1',
    postId: 'post-1',
    title: 'Eski',
    contentMd: 'Eski içerik',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function redirect(fromPath: string, toPath: string): Redirect {
  return { fromPath, toPath, code: 301 };
}

/** `createTarget`, CONTRACT_TERMS kayıtlarını içeren boş bir depo döner. */
export function definePostRepositoryContract(
  name: string,
  { describe, it, equal, rejects }: ContractHarness,
  createTarget: () => Promise<ContractTarget>,
): void {
  describe(`PostRepository sözleşmesi: ${name}`, () => {
    it('kaydedileni aynen geri verir', async () => {
      const { repo } = await createTarget();
      const draft = makeDraft({
        commentsEnabled: false,
        likesEnabled: true,
        meta: { seo: { title: 'x' } },
        termIds: ['term-2', 'term-1'],
      });
      const expected = { ...draft, termIds: ['term-1', 'term-2'], version: 1 };
      equal(await repo.save(draft, 0), expected);
      equal(await repo.getById('post-1'), expected);
      equal(await repo.getBySlug('post', 'merhaba-dunya'), expected);
      equal(await repo.getBySlug('page', 'merhaba-dunya'), null);
      equal(await repo.getById('yok'), null);
    });

    it('listede yazının serisini verir', async () => {
      const { repo } = await createTarget();
      const series = { name: 'Ağ', part: 2 };
      await repo.save(makeDraft({ meta: { series } }), 0);
      await repo.save(makeDraft({ id: 'post-2', slug: 'b', meta: { series: 'bozuk' } }), 0);
      const { items } = await repo.list({ limit: 10 });
      equal(new Map(items.map((item) => [item.id, item.series])).get('post-1'), series);
      equal(new Map(items.map((item) => [item.id, item.series])).get('post-2'), null);
    });

    it('sürümü artırır ve terimleri değiştirir', async () => {
      const { repo } = await createTarget();
      await repo.save(makeDraft({ termIds: ['term-1'] }), 0);
      const updated = await repo.save(makeDraft({ title: 'Yeni', termIds: ['term-2'] }), 1);
      equal(updated.version, 2);
      const stored = await repo.getById('post-1');
      equal(stored?.title, 'Yeni');
      equal(stored?.termIds, ['term-2']);
    });

    it('eski sürümle kaydı reddeder ve hiçbir yan etki bırakmaz', async () => {
      const { repo, listRedirects } = await createTarget();
      await repo.save(makeDraft({ termIds: ['term-1'] }), 0);
      await repo.save(makeDraft({ title: 'İkinci', termIds: ['term-1'] }), 1);
      await rejects(
        repo.save(makeDraft({ title: 'Geç kalan', termIds: ['term-2'] }), 1, {
          revision: makeRevision(),
          redirect: redirect('/blog/a/', '/blog/b/'),
        }),
        'ConflictError',
      );
      const stored = await repo.getById('post-1');
      equal(stored?.title, 'İkinci');
      equal(stored?.termIds, ['term-1']);
      equal(await repo.listRevisions('post-1', 10), []);
      equal(await listRedirects(), []);
    });

    it('var olan kimlikle yeni kayıt oluşturmaz', async () => {
      const { repo } = await createTarget();
      await repo.save(makeDraft(), 0);
      await rejects(repo.save(makeDraft({ slug: 'baska' }), 0), 'ConflictError');
    });

    it('olmayan yazıyı güncellemez', async () => {
      const { repo } = await createTarget();
      await rejects(repo.save(makeDraft({ termIds: ['term-1'] }), 3), 'ConflictError');
      equal(await repo.getById('post-1'), null);
    });

    it('aynı türde slug çakışmasını reddeder, farklı türde izin verir', async () => {
      const { repo } = await createTarget();
      await repo.save(makeDraft(), 0);
      await rejects(repo.save(makeDraft({ id: 'post-2' }), 0), 'ConflictError');
      await repo.save(makeDraft({ id: 'post-2', slug: 'baska' }), 0);
      await rejects(repo.save(makeDraft({ id: 'post-2' }), 1), 'ConflictError');
      await repo.save(makeDraft({ id: 'page-1', type: 'page' }), 0);
    });

    it('bilinmeyen terimi reddeder ve yazıyı kaydetmez', async () => {
      const { repo } = await createTarget();
      await rejects(repo.save(makeDraft({ termIds: ['yok'] }), 0), 'ValidationError');
      equal(await repo.getById('post-1'), null);
    });

    it('süzer ve imleçle her kaydı bir kez gezer', async () => {
      const { repo } = await createTarget();
      for (let i = 0; i < 5; i += 1) {
        await repo.save(
          makeDraft({
            id: `post-${i}`,
            slug: `yazi-${i}`,
            status: i === 4 ? 'trashed' : 'draft',
            // 0 ve 1 aynı anda güncellenmiş: sıralama kimlikle kararlı kalmalı.
            updatedAt: `2026-01-0${Math.max(i, 1)}T00:00:00.000Z`,
          }),
          0,
        );
      }
      const seen: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await repo.list({ limit: 2, cursor });
        seen.push(...page.items.map((p) => p.id));
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      equal(seen, ['post-4', 'post-3', 'post-2', 'post-1', 'post-0']);

      const ids = async (query: object) =>
        (await repo.list({ limit: 10, ...query })).items.map((p) => p.id);
      equal(await ids({ status: 'trashed' }), ['post-4']);
      equal(await ids({ status: 'draft', type: 'post' }), ['post-3', 'post-2', 'post-1', 'post-0']);
      equal(await ids({ type: 'page' }), []);
      await rejects(repo.list({ limit: 2, cursor: 'bozuk' }), 'ValidationError');
    });

    it('sürüm geçmişini yeniden eskiye listeler', async () => {
      const { repo } = await createTarget();
      const first = makeRevision();
      const second = makeRevision({ id: 'rev-2', createdAt: '2026-01-02T00:00:00.000Z' });
      await repo.save(makeDraft(), 0);
      await repo.save(makeDraft(), 1, { revision: first });
      await repo.save(makeDraft(), 2, { revision: second });
      equal(await repo.listRevisions('post-1', 10), [second, first]);
      equal(await repo.listRevisions('post-1', 1), [second]);
    });

    it('yönlendirme zincirini ve döngüyü önler', async () => {
      const { repo, listRedirects } = await createTarget();
      const sorted = async () =>
        [...(await listRedirects())].sort((x, y) => x.fromPath.localeCompare(y.fromPath));
      await repo.save(makeDraft(), 0);
      await repo.save(makeDraft(), 1, { redirect: redirect('/blog/a/', '/blog/b/') });
      await repo.save(makeDraft(), 2, { redirect: redirect('/blog/b/', '/blog/c/') });
      equal(await sorted(), [redirect('/blog/a/', '/blog/c/'), redirect('/blog/b/', '/blog/c/')]);

      await repo.save(makeDraft(), 3, { redirect: redirect('/blog/c/', '/blog/a/') });
      equal(await sorted(), [redirect('/blog/b/', '/blog/a/'), redirect('/blog/c/', '/blog/a/')]);
    });
  });
}
