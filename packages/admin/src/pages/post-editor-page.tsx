import type { Post, PostType, SiteData } from '@cfblog/core';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { container } from '../container.ts';
import { COVER_CROP } from '../media/crop.ts';
import { CroppedImageField } from '../media/cropped-image-field.tsx';
import { MediaIndex } from '../media/media-index.ts';
import { ContentEditor } from '../post/content-editor.tsx';
import { DraftSession, type SaveState, type StatusChange } from '../post/draft-session.ts';
import { InteractionFields } from '../post/interaction-fields.tsx';
import { localBackup } from '../post/local-backup.ts';
import { PreviewDialog } from '../post/preview-dialog.tsx';
import { ScheduleDialog } from '../post/schedule-dialog.tsx';
import { TermPicker } from '../post/term-picker.tsx';
import { usePublishing } from '../publish/publish-context.ts';
import { navigate } from '../router.ts';
import { ConfirmDialog } from '../ui/dialog.tsx';
import { Field } from '../ui/field.tsx';
import { formatDate, STATUS_LABELS } from '../ui/format.ts';
import { LoadView } from '../ui/load-view.tsx';
import { errorMessage } from '../ui/use-load.ts';

const SAVE_LABELS: Readonly<Record<SaveState, string>> = {
  saved: 'Kaydedildi',
  dirty: 'Kaydedilmemiş değişiklik var',
  saving: 'Kaydediliyor…',
  error: 'Kaydedilemedi',
  conflict: 'Çakışma',
};

interface PostEditorPageProps {
  readonly type: PostType;
  readonly id: string | null;
}

export function PostEditorPage({ type, id }: PostEditorPageProps) {
  return id === null ? <NewPost type={type} /> : <LoadedEditor id={id} />;
}

function NewPost({ type }: { readonly type: PostType }) {
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const create = async () => {
    try {
      const post = await container.api.createPost({ type, title });
      navigate(`/${type === 'post' ? 'posts' : 'pages'}/${post.id}`);
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return (
    <form
      className="card"
      onSubmit={(event) => {
        event.preventDefault();
        void create();
      }}
    >
      <h1>{type === 'post' ? 'Yeni yazı' : 'Yeni sayfa'}</h1>
      <Field label="Başlık">
        {(props) => (
          <input
            {...props}
            required
            autoFocus
            maxLength={300}
            value={title}
            onChange={({ target }) => setTitle(target.value)}
          />
        )}
      </Field>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="primary">
        Yazmaya başla
      </button>
    </form>
  );
}

function LoadedEditor({ id }: { readonly id: string }) {
  const load = useCallback(
    () => Promise.all([container.api.getPost(id), container.api.siteData()]),
    [id],
  );
  return (
    <LoadView load={load}>
      {([post, data], reload) => (
        // Sürüm değişince (ör. çakışmadan sonra) oturum sıfırdan kurulur.
        <Editor key={post.version} post={post} data={data} onReload={reload} />
      )}
    </LoadView>
  );
}

interface EditorProps {
  readonly post: Post;
  readonly data: SiteData;
  readonly onReload: () => void;
}

function Editor({ post: initial, data, onReload }: EditorProps) {
  const [session] = useState(
    () =>
      new DraftSession(initial, {
        update: container.api.updatePost,
        load: container.api.getPost,
        backup: localBackup,
      }),
  );
  const [media] = useState(() => new MediaIndex(data.media));
  const { post, form, state, error } = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const { busy, publish, prepareSchedule } = usePublishing();
  const [recovered, setRecovered] = useState(session.recovered);
  const [preview, setPreview] = useState<Post | null>(null);
  const [trashing, setTrashing] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  // Editör metnin sahibidir; dışarıdan değişince yeniden kurulmalı.
  const [editorKey, setEditorKey] = useState(0);

  useEffect(() => () => session.close(), [session]);
  useEffect(() => {
    if (state === 'saved') return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [state]);

  const change = async (changes: StatusChange) => {
    const statuses = [post.status, changes.status ?? post.status];
    if (!(await session.save(changes))) return;
    if (statuses.includes('published')) await publish('publish');
    else if (statuses.includes('scheduled')) await prepareSchedule();
  };
  const changeStatus = (status: Post['status']) => change({ status });

  const isPublished = post.status === 'published';
  const isScheduled = post.status === 'scheduled';
  const missingAlt = form.contentMd.match(/!\[\s*\]\(/g)?.length ?? 0;
  const disabled = busy || state === 'saving' || state === 'conflict';

  return (
    <div className="post-editor">
      <h1 className="visually-hidden">Düzenle: {post.title}</h1>
      <div className="editor-bar">
        <span className={`badge badge-${post.status}`}>{STATUS_LABELS[post.status]}</span>
        {isScheduled && post.publishedAt !== null && (
          <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
        )}
        <span role="status">{SAVE_LABELS[state]}</span>
        <div className="actions">
          <button type="button" onClick={() => setPreview({ ...post, ...form })}>
            Önizle
          </button>
          {post.status === 'trashed' ? (
            <button type="button" disabled={disabled} onClick={() => void changeStatus('draft')}>
              Çöp kutusundan çıkar
            </button>
          ) : (
            <>
              {!isPublished && (
                <>
                  <button type="button" disabled={disabled} onClick={() => void change({})}>
                    {isScheduled ? 'Güncelle' : 'Kaydet'}
                  </button>
                  <button type="button" disabled={disabled} onClick={() => setScheduling(true)}>
                    {isScheduled ? 'Tarihi değiştir' : 'Zamanla'}
                  </button>
                </>
              )}
              <button
                type="button"
                className="primary"
                disabled={disabled}
                onClick={() => void changeStatus('published')}
              >
                {isPublished ? 'Güncelle' : isScheduled ? 'Şimdi yayınla' : 'Yayınla'}
              </button>
            </>
          )}
        </div>
      </div>

      {state === 'error' && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {state === 'conflict' && (
        <div className="notice notice-error" role="alert">
          <p>
            Bu yazı başka bir sekmede değiştirilmiş. Üzerine yazmamak için kaydetme durduruldu.
            Yenileyince sunucudaki hali açılır. Buradaki metni geri yükleyebilirsiniz.
          </p>
          <button
            type="button"
            onClick={() => {
              session.close();
              onReload();
            }}
          >
            Yenile
          </button>
        </div>
      )}
      {recovered && (
        <div className="notice" role="status">
          <p>Bu yazıda kaydedilmemiş değişiklikler bulundu.</p>
          <div className="actions">
            <button
              type="button"
              onClick={() => {
                session.edit(recovered);
                setRecovered(null);
                setEditorKey((n) => n + 1);
              }}
            >
              Geri yükle
            </button>
            <button
              type="button"
              onClick={() => {
                session.discardRecovered();
                setRecovered(null);
              }}
            >
              Sil
            </button>
          </div>
        </div>
      )}
      {missingAlt > 0 && (
        <p className="notice">{missingAlt} görselin alt metni boş. Süs değilse ekleyin.</p>
      )}
      {(isPublished || isScheduled) && state === 'dirty' && (
        <p className="hint">
          Değişiklikler siz “Güncelle” diyene kadar yalnızca bu tarayıcıda saklanır.
        </p>
      )}

      <div className="editor-columns">
        <div>
          <input
            className="title-input"
            aria-label="Başlık"
            placeholder="Başlık"
            maxLength={300}
            value={form.title}
            onChange={({ target }) => session.edit({ title: target.value })}
          />
          <ContentEditor
            key={editorKey}
            markdown={form.contentMd}
            media={media}
            onChange={(contentMd) => session.edit({ contentMd })}
          />
        </div>
        <aside className="card" aria-label="Yazı ayarları">
          <Field label="Adres" hint="Yayındayken değişirse eski adres yenisine yönlendirilir.">
            {(props) => (
              <input
                {...props}
                value={form.slug}
                onChange={({ target }) => session.edit({ slug: target.value })}
              />
            )}
          </Field>
          <Field label="Özet" hint="Boş bırakılırsa yazının başından alınır.">
            {(props) => (
              <textarea
                {...props}
                rows={4}
                maxLength={1000}
                value={form.excerpt}
                onChange={({ target }) => session.edit({ excerpt: target.value })}
              />
            )}
          </Field>
          <CroppedImageField
            label="Kapak görseli"
            hint="1200 × 630 px. WhatsApp ve sosyal medyada da bu görsel görünür."
            target={COVER_CROP}
            withAlt
            value={media.get(form.coverMediaId)}
            onChange={(cover) => {
              if (cover) media.add(cover);
              session.edit({ coverMediaId: cover?.id ?? null });
            }}
          />
          {post.type === 'post' && (
            <TermPicker
              terms={data.terms}
              selected={form.termIds}
              onChange={(termIds) => session.edit({ termIds })}
            />
          )}
          <InteractionFields
            value={form}
            inheritLabel={post.type === 'post' ? 'Site ayarı' : 'Kapalı (sayfa)'}
            onChange={(changes) => session.edit(changes)}
          />
          {(isPublished || isScheduled) && (
            <button type="button" disabled={disabled} onClick={() => void changeStatus('draft')}>
              {isPublished ? 'Yayından kaldır' : 'Zamanlamayı iptal et'}
            </button>
          )}
          {post.status !== 'trashed' && (
            <button
              type="button"
              className="danger"
              disabled={disabled}
              onClick={() => setTrashing(true)}
            >
              Çöpe taşı
            </button>
          )}
        </aside>
      </div>

      {preview && <PreviewDialog post={preview} onClose={() => setPreview(null)} />}
      {scheduling && (
        <ScheduleDialog
          current={post.publishedAt}
          onSubmit={(publishedAt) => void change({ status: 'scheduled', publishedAt })}
          onClose={() => setScheduling(false)}
        />
      )}
      {trashing && (
        <ConfirmDialog
          title="Çöpe taşı"
          message={
            isPublished
              ? 'Yazı siteden kaldırılır ve çöp kutusuna taşınır.'
              : 'Yazı çöp kutusuna taşınır.'
          }
          confirmLabel="Çöpe taşı"
          onConfirm={() => void changeStatus('trashed')}
          onClose={() => setTrashing(false)}
        />
      )}
    </div>
  );
}
