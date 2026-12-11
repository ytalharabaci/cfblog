import { useEffect, useState } from 'react';
import { container } from '../container.ts';
import { browserImages } from '../import/browser-images.ts';
import type { ImportedPost, ImportSource } from '../import/importer.ts';
import { importPosts, type ImportReport } from '../import/import-posts.ts';
import { createImporters } from '../import/importers.ts';
import { usePublishing } from '../publish/publish-context.ts';
import { Field } from '../ui/field.tsx';
import { formatDate } from '../ui/format.ts';
import { errorMessage } from '../ui/use-load.ts';

interface Found extends ImportSource {
  /** Blogda aynı adreste bir yazı var; yeniden eklenmez. */
  readonly existing: ReadonlySet<string>;
}

type Stage =
  | { readonly kind: 'choose' }
  | { readonly kind: 'reading' }
  | { readonly kind: 'ready'; readonly found: Found }
  | { readonly kind: 'running'; readonly done: number; readonly total: number; title: string }
  | { readonly kind: 'done'; readonly report: ImportReport };

/** Bir klasördeki yazıları görselleriyle birlikte bloga ekler. */
export function ImportPage() {
  const [stage, setStage] = useState<Stage>({ kind: 'choose' });
  const [error, setError] = useState('');
  const isRunning = stage.kind === 'running';

  useEffect(() => {
    if (!isRunning) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isRunning]);

  const run = async (work: () => Promise<Stage>) => {
    setError('');
    try {
      setStage(await work());
    } catch (e) {
      setError(errorMessage(e));
      setStage({ kind: 'choose' });
    }
  };
  const choose = (files: readonly File[]) => {
    setStage({ kind: 'reading' });
    void run(async () => ({ kind: 'ready', found: await readFiles(files) }));
  };
  const start = (posts: readonly ImportedPost[], publish: boolean) =>
    run(async () => {
      const report = await importPosts(container.api, browserImages, posts, {
        publish,
        now: new Date(),
        onProgress: (done, total, title) => setStage({ kind: 'running', done, total, title }),
      });
      return { kind: 'done', report };
    });

  return (
    <>
      <div className="page-title">
        <div>
          <h1>Yazıları içe aktar</h1>
          <p className="hint">
            Bilgisayarınızdaki Markdown yazıları görselleriyle birlikte bloga eklenir.
          </p>
        </div>
        <a className="button" href="#/posts">
          Yazılara dön
        </a>
      </div>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {(stage.kind === 'choose' || stage.kind === 'ready') && <FolderField onChoose={choose} />}
      {stage.kind === 'reading' && <p role="status">Yazılar okunuyor…</p>}
      {stage.kind === 'ready' && (
        <Preview found={stage.found} onStart={(posts, publish) => void start(posts, publish)} />
      )}
      {stage.kind === 'running' && (
        <div className="card" role="status">
          <p>
            {stage.done + 1 > stage.total ? stage.total : stage.done + 1}/{stage.total}{' '}
            {stage.title}
          </p>
          <progress aria-label="İçe aktarma ilerlemesi" value={stage.done} max={stage.total} />
          <p className="hint">Bitene kadar bu sekmeyi kapatmayın.</p>
        </div>
      )}
      {stage.kind === 'done' && <Report report={stage.report} />}
    </>
  );
}

function FolderField({ onChoose }: { readonly onChoose: (files: readonly File[]) => void }) {
  return (
    <section className="card">
      <Field
        label="Klasör seçin"
        hint="İçindeki .md dosyaları yazı olur. Başlık, tarih, kategori ve etiketler dosyanın başındaki bilgilerden alınır."
      >
        {(props) => (
          <input
            {...props}
            type="file"
            multiple
            webkitdirectory=""
            onChange={({ target }) => {
              if (target.files?.length) onChoose([...target.files]);
              target.value = '';
            }}
          />
        )}
      </Field>
    </section>
  );
}

interface PreviewProps {
  readonly found: Found;
  readonly onStart: (posts: readonly ImportedPost[], publish: boolean) => void;
}

function Preview({ found: { posts, errors, existing }, onStart }: PreviewProps) {
  const [publish, setPublish] = useState(true);
  const fresh = posts.filter(({ slug }) => !existing.has(slug));
  if (posts.length === 0 && errors.length === 0) {
    return <p className="empty">Bu klasörde Markdown yazısı yok.</p>;
  }
  return (
    <>
      <Problems title="Okunamayan dosyalar" items={errors} />
      <section className="card">
        <h2>{posts.length} yazı bulundu</h2>
        {fresh.length < posts.length && (
          <p className="hint">
            {posts.length - fresh.length} yazı zaten blogda var, yeniden eklenmez.
          </p>
        )}
        <ul className="list">
          {posts.map((post, index) => (
            <li key={index}>
              <span>
                {post.title}
                {post.warnings.length > 0 && (
                  <small className="hint"> {post.warnings.join(' ')}</small>
                )}
              </span>
              <span className="badge">
                {existing.has(post.slug) ? 'Blogda var' : `${post.images.size} görsel`}
              </span>
              {post.publishedAt !== null && (
                <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
              )}
            </li>
          ))}
        </ul>
        <fieldset className="field">
          <legend>Nasıl eklensin?</legend>
          <label>
            <input type="radio" name="status" checked={publish} onChange={() => setPublish(true)} />{' '}
            Yayına hazır. Siteyi yayınlayınca görünürler.
          </label>
          <label>
            <input
              type="radio"
              name="status"
              checked={!publish}
              onChange={() => setPublish(false)}
            />{' '}
            Taslak. Her birini kendiniz yayınlarsınız.
          </label>
        </fieldset>
        <button
          type="button"
          className="primary"
          disabled={fresh.length === 0}
          onClick={() => onStart(fresh, publish)}
        >
          {fresh.length} yazıyı ekle
        </button>
      </section>
    </>
  );
}

function Report({ report: { added, problems } }: { readonly report: ImportReport }) {
  const { busy, publish } = usePublishing();
  return (
    <>
      <div className="notice notice-success" role="status">
        <p>{added} yazı eklendi. Siteyi yayınlayana kadar ziyaretçiler görmez.</p>
        <button type="button" disabled={busy} onClick={() => void publish('publish')}>
          Siteyi şimdi yayınla
        </button>
      </div>
      <Problems title="Dikkat edilecekler" items={problems} />
    </>
  );
}

function Problems({ title, items }: { readonly title: string; readonly items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <section className="notice notice-error">
      <div>
        <p>{title}:</p>
        <ul>
          {items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

async function readFiles(files: readonly File[]): Promise<Found> {
  const inputs = files.map((file) => ({ path: file.webkitRelativePath || file.name, file }));
  const sources = await Promise.all(
    createImporters()
      .all()
      .map((importer) => importer.read(inputs)),
  );
  return {
    posts: sources
      .flatMap(({ posts }) => posts)
      .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')),
    errors: sources.flatMap(({ errors }) => errors),
    existing: await container.api.postSlugs(),
  };
}
