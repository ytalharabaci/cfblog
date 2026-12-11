import {
  type Post,
  type PostSeries,
  readSeries,
  type UpdatePostInput,
  withSeries,
} from '@cfblog/core';
import { ApiError } from '../api/client.ts';

export type DraftForm = Pick<
  Post,
  | 'title'
  | 'slug'
  | 'excerpt'
  | 'contentMd'
  | 'coverMediaId'
  | 'termIds'
  | 'commentsEnabled'
  | 'likesEnabled'
> & { readonly series: PostSeries | null };

/** Yazının metniyle birlikte değişen yayın durumu. */
export type StatusChange = Partial<Pick<Post, 'status' | 'publishedAt'>>;

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';

export interface DraftSnapshot {
  readonly post: Post;
  readonly form: DraftForm;
  readonly state: SaveState;
  readonly error: string;
}

export interface DraftBackup {
  read(postId: string): DraftForm | null;
  write(postId: string, form: DraftForm): void;
  clear(postId: string): void;
}

export interface DraftSessionDeps {
  readonly update: (id: string, input: UpdatePostInput) => Promise<Post>;
  readonly load: (id: string) => Promise<Post>;
  readonly backup: DraftBackup;
}

/** D1 yazma kotası için otomatik kayıt bundan sık olmaz. */
export const AUTOSAVE_MS = 30_000;
const BACKUP_MS = 1_000;

/**
 * Açık yazının düzenleme oturumu. Taslaklar kendiliğinden kaydedilir. Yayındaki yazı
 * kaydedilmez, yalnızca tarayıcıda yedeklenir: yarım kalan düzenleme, başka bir yazı
 * yayınlandığında siteye çıkmamalıdır.
 */
export class DraftSession {
  #snapshot: DraftSnapshot;
  /** Sayfa açılırken bulunan, kaydedilmemiş eski değişiklikler. */
  #recovered: DraftForm | null;
  #saving: Promise<boolean> | null = null;
  #autosave: ReturnType<typeof setTimeout> | undefined;
  #backupTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #listeners = new Set<() => void>();
  readonly #deps: DraftSessionDeps;

  constructor(post: Post, deps: DraftSessionDeps) {
    this.#deps = deps;
    const form = formOf(post);
    this.#snapshot = { post, form, state: 'saved', error: '' };
    const backup = deps.backup.read(post.id);
    this.#recovered = backup && !sameForm(backup, form) ? backup : null;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  readonly getSnapshot = (): DraftSnapshot => this.#snapshot;

  get recovered(): DraftForm | null {
    return this.#recovered;
  }

  discardRecovered(): void {
    if (!this.#recovered) return;
    this.#recovered = null;
    this.#deps.backup.clear(this.#snapshot.post.id);
  }

  edit(changes: Partial<DraftForm>): void {
    const form = { ...this.#snapshot.form, ...changes };
    if (sameForm(form, this.#snapshot.form)) return;
    this.#recovered = null;
    const { state } = this.#snapshot;
    this.#set({ form, state: state === 'conflict' || state === 'saving' ? state : 'dirty' });
    this.#scheduleBackup();
    this.#scheduleAutosave();
  }

  /** Kaydeder; isteğe bağlı olarak durumu da değiştirir. Başarılıysa `true`. */
  async save(change: StatusChange = {}): Promise<boolean> {
    clearTimeout(this.#autosave);
    this.#autosave = undefined;
    while (this.#saving) await this.#saving;
    if (this.#snapshot.state === 'conflict') return false;

    const { post, form } = this.#snapshot;
    const changesStatus =
      (change.status !== undefined && change.status !== post.status) ||
      (change.publishedAt !== undefined && change.publishedAt !== post.publishedAt);
    if (!changesStatus && sameForm(form, formOf(post))) {
      this.#markSaved();
      return true;
    }
    this.#saving = this.#send(post, form, changesStatus ? change : {}).finally(() => {
      this.#saving = null;
    });
    return this.#saving;
  }

  /** Editörden çıkılırken çağrılır. */
  close(): void {
    clearTimeout(this.#autosave);
    clearTimeout(this.#backupTimer);
    const { state, post, form } = this.#snapshot;
    if (state === 'saved') return;
    this.#deps.backup.write(post.id, form);
    if (post.status === 'draft' && state === 'dirty') void this.save();
  }

  async #send(post: Post, form: DraftForm, change: StatusChange): Promise<boolean> {
    this.#set({ state: 'saving', error: '' });
    const { series, ...fields } = form;
    try {
      const saved = await this.#deps.update(post.id, {
        ...fields,
        meta: withSeries(post.meta, series),
        version: post.version,
        ...change,
      });
      const current = this.#snapshot.form;
      if (sameForm(current, form)) {
        this.#set({ post: saved, form: formOf(saved) });
        this.#markSaved();
      } else {
        // Kayıt sürerken yazmaya devam edilmiş.
        this.#set({ post: saved, state: 'dirty' });
        this.#scheduleAutosave();
      }
      return true;
    } catch (error) {
      const changedElsewhere = await this.#isChangedElsewhere(error, post);
      this.#set({
        state: changedElsewhere ? 'conflict' : 'error',
        error: error instanceof Error ? error.message : 'Kaydedilemedi.',
      });
      return false;
    }
  }

  /** Çakışma, adresin dolu olmasından da kaynaklanabilir; o düzeltilebilir bir hatadır. */
  async #isChangedElsewhere(error: unknown, post: Post): Promise<boolean> {
    if (!(error instanceof ApiError) || error.code !== 'conflict') return false;
    try {
      return (await this.#deps.load(post.id)).version !== post.version;
    } catch {
      return false;
    }
  }

  #markSaved(): void {
    clearTimeout(this.#backupTimer);
    this.#deps.backup.clear(this.#snapshot.post.id);
    this.#set({ state: 'saved', error: '' });
  }

  #scheduleAutosave(): void {
    const { post, state } = this.#snapshot;
    if (post.status !== 'draft' || state === 'conflict') return;
    this.#autosave ??= setTimeout(() => void this.save(), AUTOSAVE_MS);
  }

  #scheduleBackup(): void {
    clearTimeout(this.#backupTimer);
    this.#backupTimer = setTimeout(() => {
      this.#deps.backup.write(this.#snapshot.post.id, this.#snapshot.form);
    }, BACKUP_MS);
  }

  #set(changes: Partial<DraftSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...changes };
    for (const listener of this.#listeners) listener();
  }
}

function formOf(post: Post): DraftForm {
  const { title, slug, excerpt, contentMd, coverMediaId, termIds } = post;
  const { commentsEnabled, likesEnabled } = post;
  return {
    title,
    slug,
    excerpt,
    contentMd,
    coverMediaId,
    termIds,
    commentsEnabled,
    likesEnabled,
    series: readSeries(post.meta),
  };
}

function sameForm(a: DraftForm, b: DraftForm): boolean {
  return (
    a.title === b.title &&
    a.slug === b.slug &&
    a.excerpt === b.excerpt &&
    a.contentMd === b.contentMd &&
    a.coverMediaId === b.coverMediaId &&
    a.commentsEnabled === b.commentsEnabled &&
    a.likesEnabled === b.likesEnabled &&
    a.series?.name === b.series?.name &&
    a.series?.part === b.series?.part &&
    a.termIds.toSorted().join() === b.termIds.toSorted().join()
  );
}
