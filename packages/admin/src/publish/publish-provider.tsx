import { type ReactNode, useCallback, useMemo, useRef, useState } from 'react';
import { container } from '../container.ts';
import { errorMessage } from '../ui/use-load.ts';
import type { PublishStep } from './deploy-client.ts';
import { PublishContext, type Publishing } from './publish-context.ts';
import { buildWholeSite } from './site-builder.ts';

type Status =
  | { readonly kind: 'running'; readonly step: PublishStep; readonly done: number; total: number }
  | { readonly kind: 'done'; readonly message: string }
  | { readonly kind: 'failed'; readonly message: string };

const STEP_LABELS: Readonly<Record<PublishStep, string>> = {
  build: 'Sayfalar hazırlanıyor',
  upload: 'Dosyalar yükleniyor',
  finalize: 'Yayına alınıyor',
};

export function PublishProvider({ children }: { readonly children: ReactNode }) {
  const [status, setStatus] = useState<Status | null>(null);
  const running = useRef(false);

  const publish = useCallback<Publishing['publish']>(async (kind) => {
    if (running.current) return false;
    running.current = true;
    const progress = (step: PublishStep, done: number, total: number) =>
      setStatus({ kind: 'running', step, done, total });
    progress('build', 0, 0);
    try {
      const build = () =>
        buildWholeSite(container.api, (done, total) => progress('build', done, total));
      const { filesChanged, warning } = await container.deploy.publish(kind, build, progress);
      const summary = filesChanged === 0 ? 'Değişiklik yoktu.' : `${filesChanged} dosya değişti.`;
      setStatus({ kind: 'done', message: ['Site yayında.', summary, warning].join(' ').trim() });
      return true;
    } catch (error) {
      setStatus({
        kind: 'failed',
        message: `Yayınlanamadı, site eski haliyle duruyor. ${errorMessage(error)}`,
      });
      return false;
    } finally {
      running.current = false;
    }
  }, []);

  const busy = status?.kind === 'running';
  const value = useMemo(() => ({ busy, publish }), [busy, publish]);
  return (
    <PublishContext value={value}>
      {children}
      <div className="publish-status" role="status">
        {status && <StatusPanel status={status} onClose={() => setStatus(null)} />}
      </div>
    </PublishContext>
  );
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
