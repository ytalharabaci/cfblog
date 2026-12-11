import type { PostStatus, PostSummary, PostType } from '@cfblog/core';
import { useCallback, useState } from 'react';
import { container } from '../container.ts';
import { formatDate, STATUS_LABELS } from '../ui/format.ts';
import { LoadView } from '../ui/load-view.tsx';
import { errorMessage } from '../ui/use-load.ts';

const FILTERS: readonly { readonly status: PostStatus | null; readonly label: string }[] = [
  { status: null, label: 'Tümü' },
  { status: 'draft', label: 'Taslak' },
  { status: 'scheduled', label: 'Zamanlanmış' },
  { status: 'published', label: 'Yayında' },
  { status: 'trashed', label: 'Çöp kutusu' },
];

export function PostsPage({ type }: { readonly type: PostType }) {
  const [status, setStatus] = useState<PostStatus | null>(null);
  const load = useCallback(() => container.api.listPosts({ type, status }), [type, status]);
  const section = type === 'post' ? 'posts' : 'pages';

  return (
    <>
      <div className="page-title">
        <div>
          <h1>{type === 'post' ? 'Yazılar' : 'Sayfalar'}</h1>
          <p className="hint">
            {type === 'post'
              ? 'Tarihe göre sıralanır. Ana sayfada, kategorilerde ve RSS’te görünür.'
              : 'Hakkımda, İletişim gibi kalıcı sayfalar. Yazı listesinde görünmez. Ayarlar’dan menüye eklenir.'}
          </p>
        </div>
        <span className="actions">
          {type === 'post' && (
            <a className="button" href="#/posts/import">
              İçe aktar
            </a>
          )}
          <a className="button primary" href={`#/${section}/new`}>
            {type === 'post' ? 'Yeni yazı' : 'Yeni sayfa'}
          </a>
        </span>
      </div>
      <div className="filters" role="group" aria-label="Durum süzgeci">
        {FILTERS.map(({ status: value, label }) => (
          <button
            key={label}
            type="button"
            aria-pressed={status === value}
            onClick={() => setStatus(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <LoadView load={load}>
        {(page) => (
          <PostList first={page} section={section} filter={{ type, status }} key={status} />
        )}
      </LoadView>
    </>
  );
}

interface PostPage {
  readonly items: readonly PostSummary[];
  readonly nextCursor: string | null;
}

interface PostListProps {
  readonly first: PostPage;
  readonly section: string;
  readonly filter: { readonly type: PostType; readonly status: PostStatus | null };
}

function PostList({ first, section, filter }: PostListProps) {
  const [more, setMore] = useState<PostPage>({ items: [], nextCursor: first.nextCursor });
  const [error, setError] = useState('');
  const items = [...first.items, ...more.items];
  if (items.length === 0) return <p className="empty">Burada henüz bir şey yok.</p>;

  const loadMore = async (cursor: string) => {
    try {
      const page = await container.api.listPosts({ ...filter, cursor });
      setMore((current) => ({ ...page, items: [...current.items, ...page.items] }));
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const { nextCursor } = more;
  return (
    <>
      <ul className="list">
        {items.map((post) => (
          <li key={post.id}>
            <a href={`#/${section}/${post.id}`}>{post.title}</a>
            <span className={`badge badge-${post.status}`}>{STATUS_LABELS[post.status]}</span>
            <time dateTime={post.updatedAt}>{formatDate(post.updatedAt)}</time>
          </li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
      {nextCursor !== null && (
        <button type="button" onClick={() => void loadMore(nextCursor)}>
          Daha fazla göster
        </button>
      )}
    </>
  );
}
