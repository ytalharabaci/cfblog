import type { CommentStatus, ModeratedComment } from '@cfblog/core';
import { useCallback, useState } from 'react';
import { container } from '../container.ts';
import { ConfirmDialog } from '../ui/dialog.tsx';
import { formatDate } from '../ui/format.ts';
import { LoadView } from '../ui/load-view.tsx';
import { errorMessage } from '../ui/use-load.ts';

const FILTERS: readonly { readonly status: CommentStatus; readonly label: string }[] = [
  { status: 'pending', label: 'Bekleyen' },
  { status: 'approved', label: 'Onaylı' },
  { status: 'spam', label: 'İstenmeyen' },
  { status: 'trashed', label: 'Çöp kutusu' },
];

const ACTIONS: readonly { readonly status: CommentStatus; readonly label: string }[] = [
  { status: 'approved', label: 'Onayla' },
  { status: 'spam', label: 'İstenmeyen' },
  { status: 'trashed', label: 'Çöpe taşı' },
];

export function CommentsPage() {
  const [status, setStatus] = useState<CommentStatus>('pending');
  const load = useCallback(() => container.api.listComments(status), [status]);
  return (
    <>
      <div className="page-title">
        <h1>Yorumlar</h1>
      </div>
      <div className="filters" role="group" aria-label="Durum süzgeci">
        {FILTERS.map(({ status: value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            onClick={() => setStatus(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <LoadView load={load}>
        {(page, reload) => <CommentList key={status} page={page} onReload={reload} />}
      </LoadView>
    </>
  );
}

type CommentPage = Awaited<ReturnType<typeof container.api.listComments>>;

interface CommentListProps {
  readonly page: CommentPage;
  readonly onReload: () => void;
}

function CommentList({ page, onReload }: CommentListProps) {
  const [state, setState] = useState(page);
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const { items, nextCursor } = state;

  const run = async (id: string, work: () => Promise<void>, done: string) => {
    try {
      await work();
      setState((current) => ({
        ...current,
        items: current.items.filter((item) => item.id !== id),
      }));
      setMessage(done ? { kind: 'info', text: done } : null);
    } catch (e) {
      setMessage({ kind: 'error', text: errorMessage(e) });
    }
  };
  const move = (comment: ModeratedComment, status: CommentStatus) =>
    run(
      comment.id,
      () => container.api.setCommentStatus(comment.id, status),
      status === 'approved'
        ? 'Onaylandı. Sitede birkaç dakika içinde görünür.'
        : comment.status === 'approved'
          ? 'Yayınlanmış sayfadan da kalkması için "Siteyi yayınla" düğmesini kullanın.'
          : '',
    );
  const loadMore = async (cursor: string, status: CommentStatus) => {
    try {
      const more = await container.api.listComments(status, cursor);
      setState({ ...more, items: [...items, ...more.items] });
    } catch (e) {
      setMessage({ kind: 'error', text: errorMessage(e) });
    }
  };
  const last = items.at(-1);

  return (
    <>
      {message && (
        <p
          className={message.kind === 'error' ? 'notice notice-error' : 'notice'}
          role={message.kind === 'error' ? 'alert' : 'status'}
        >
          {message.text}
        </p>
      )}
      {items.length === 0 && <p className="empty">Burada yorum yok.</p>}
      <ul className="comment-cards">
        {items.map((comment) => (
          <li key={comment.id} className="card">
            <p>
              <strong>{comment.authorName}</strong>
              <span className="hint">
                {' '}
                · {formatDate(comment.createdAt)} ·{' '}
                <a href={`#/posts/${comment.postId}`}>{comment.postTitle}</a>
                {comment.parentId !== null && ' · yanıt'}
              </span>
            </p>
            <p className="comment-content">{comment.content}</p>
            <div className="actions">
              {ACTIONS.filter(({ status }) => status !== comment.status).map(
                ({ status, label }) => (
                  <button key={status} type="button" onClick={() => void move(comment, status)}>
                    {label}
                  </button>
                ),
              )}
              {(comment.status === 'trashed' || comment.status === 'spam') && (
                <button type="button" className="danger" onClick={() => setDeleting(comment.id)}>
                  Kalıcı sil
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {nextCursor !== null && last ? (
        <button type="button" onClick={() => void loadMore(nextCursor, last.status)}>
          Daha fazla göster
        </button>
      ) : (
        nextCursor !== null && (
          <button type="button" onClick={onReload}>
            Kalanları göster
          </button>
        )
      )}
      {deleting !== null && (
        <ConfirmDialog
          title="Yorumu sil"
          message="Yorum kalıcı olarak silinir."
          confirmLabel="Kalıcı sil"
          onConfirm={() => void run(deleting, () => container.api.deleteComment(deleting), '')}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}
