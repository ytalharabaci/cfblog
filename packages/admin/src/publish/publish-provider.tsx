import type { Post } from '@cfblog/core';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import { container } from '../container.ts';
import { downloadRelease } from '../update/new-release.ts';
import { reloadIntoNewPanel, resumeUpdate } from '../update/reload.ts';
import { errorMessage } from '../ui/use-load.ts';
import type { PublishStep } from './deploy-client.ts';
import { PublishContext, type Publishing } from './publish-context.ts';
import { buildWholeSite, loadBuilderModules, loadSnapshot } from './site-builder.ts';

type Status =
  | { readonly kind: 'running'; readonly step: PublishStep; readonly done: number; total: number }
  | { readonly kind: 'done'; readonly message: string }
  | { readonly kind: 'failed'; readonly message: string };

type OnProgress = (step: PublishStep, done: number, total: number) => void;

const STEP_LABELS: Readonly<Record<PublishStep, string>> = {
  download: 'Yeni sürüm indiriliyor',
  build: 'Sayfalar hazırlanıyor',
  upload: 'Dosyalar yükleniyor',
  finalize: 'Yayına alınıyor',
};

export function PublishProvider({ children }: { readonly children: ReactNode }) {
  const [status, setStatus] = useState<Status | null>(null);
  /** Zamanı gelse de yayınlanamayacak yazılar. */
  const [unready, setUnready] = useState<readonly string[]>([]);
  const running = useRef(false);

  const run = useCallback(
    async (work: (progress: OnProgress) => Promise<string>): Promise<boolean> => {
      if (running.current) return false;
      running.current = true;
      const progress: OnProgress = (step, done, total) =>
        setStatus({ kind: 'running', step, done, total });
      progress('build', 0, 0);
      try {
        setStatus({ kind: 'done', message: await work(progress) });
        return true;
      } catch (error) {
        setStatus({ kind: 'failed', message: errorMessage(error) });
        return false;
      } finally {
        running.current = false;
        setUnready(await unreadyPosts());
      }
    },
    [],
  );

  const publish = useCallback<Publishing['publish']>(
    (kind) =>
      run(async (progress) => {
        const summary = await publishSite(kind, progress);
        // Her yayın, bekleyen yazıların hazırlığını geçersiz kılar.
        await withPrefix('Site yayında ama zamanlanmış yazılar hazırlanamadı.', () =>
          prepareScheduled(progress),
        );
        return summary;
      }),
    [run],
  );
  const update = useCallback<Publishing['update']>(
    (release) =>
      run(async (progress) => {
        progress('download', 0, 0);
        const files = await withPrefix(
          'Güncellenemedi, blogunuz eski haliyle duruyor.',
          async () => {
            const downloaded = await downloadRelease(release);
            await container.deploy.update(downloaded, progress);
            return downloaded;
          },
        );
        await reloadIntoNewPanel(files);
        return `cfblog ${files.version} kuruldu, sayfa yenileniyor…`;
      }),
    [run],
  );
  const prepareSchedule = useCallback(
    () =>
      run(async (progress) => {
        await withPrefix('Zamanlanmış yazılar hazırlanamadı.', () => prepareScheduled(progress));
        return 'Zamanlama güncellendi.';
      }),
    [run],
  );

  const check = useEffectEvent(async () => {
    const titles = await unreadyPosts();
    if (!running.current) setUnready(titles);
  });
  useEffect(() => void check(), []);

  // Güncellemeyle temalar ve bloklar da yenilendi; site yeni sürümle yeniden derlenir.
  const resume = useEffectEvent(() => {
    void resumeUpdate(loadBuilderModules, () => void publish('rebuild'));
  });
  useEffect(() => {
    const timer = setTimeout(() => resume());
    return () => clearTimeout(timer);
  }, []);

  const busy = status?.kind === 'running';
  const value = useMemo(
    () => ({ busy, publish, update, prepareSchedule }),
    [busy, publish, update, prepareSchedule],
  );
  return (
    <PublishContext value={value}>
      {children}
      <div className="publish-status" role="status">
        {unready.length > 0 && !busy && (
          <div className="notice notice-error">
            <p>Zamanı gelince yayınlanamayacak yazı var: {unready.join(', ')}.</p>
            <button type="button" onClick={() => void prepareSchedule()}>
              Şimdi hazırla
            </button>
          </div>
        )}
        {status && <StatusPanel status={status} onClose={() => setStatus(null)} />}
      </div>
    </PublishContext>
  );
}

async function publishSite(
  kind: Parameters<Publishing['publish']>[0],
  progress: OnProgress,
): Promise<string> {
  const build = async () => {
    const snapshot = await loadSnapshot(container.api, { withScheduled: false });
    return buildWholeSite(snapshot, new Date(), (done, total) => progress('build', done, total));
  };
  const { filesChanged, warning } = await withPrefix(
    'Yayınlanamadı, site eski haliyle duruyor.',
    () => container.deploy.publish(kind, build, progress),
  );
  const summary = filesChanged === 0 ? 'Değişiklik yoktu.' : `${filesChanged} dosya değişti.`;
  return ['Site yayında.', summary, warning].join(' ').trim();
}

/** Bekleyen her yazı için siteyi, yazının yayınlanacağı andaki haliyle hazırlar. */
async function prepareScheduled(progress: OnProgress): Promise<void> {
  if ((await container.api.schedule()).length === 0) {
    await container.deploy.schedule([], progress);
    return;
  }
  const snapshot = await loadSnapshot(container.api, { withScheduled: true });
  const waiting = snapshot.posts
    .filter((post): post is Post & { publishedAt: string } => post.status === 'scheduled')
    .sort((a, b) => a.publishedAt.localeCompare(b.publishedAt) || a.id.localeCompare(b.id));
  const now = Date.now();
  await container.deploy.schedule(
    waiting.map((post) => ({
      postId: post.id,
      postVersion: post.version,
      build: () => {
        const at = new Date(Math.max(Date.parse(post.publishedAt), now));
        return buildWholeSite(snapshot, at, (done, total) => progress('build', done, total));
      },
    })),
    progress,
  );
}

/** Okunamazsa boş döner; bu yalnızca bir uyarıdır, paneli kullanmayı engellememeli. */
async function unreadyPosts(): Promise<readonly string[]> {
  try {
    const items = await container.api.schedule();
    return items.filter(({ isReady }) => !isReady).map(({ title }) => title);
  } catch {
    return [];
  }
}

async function withPrefix<T>(prefix: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw new Error(`${prefix} ${errorMessage(error)}`, { cause: error });
  }
}

function StatusPanel({ status, onClose }: { status: Status; onClose: () => void }) {
  if (status.kind === 'running') {
    const { step, done, total } = status;
    const value = total > 0 ? { value: done, max: total } : {};
    return (
      <div className="notice">
        <p>
          {STEP_LABELS[step]}
          {total > 1 && ` (${done}/${total})`}
        </p>
        <progress aria-label="Yayın ilerlemesi" {...value} />
      </div>
    );
  }
  return (
    <div className={status.kind === 'done' ? 'notice notice-success' : 'notice notice-error'}>
      <p>{status.message}</p>
      <div className="actions">
        {status.kind === 'done' && (
          <a href="/" target="_blank" rel="noopener">
            Siteyi aç
          </a>
        )}
        <button type="button" onClick={onClose}>
          Kapat
        </button>
      </div>
    </div>
  );
}
