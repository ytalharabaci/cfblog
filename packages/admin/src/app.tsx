import { lazy, Suspense } from 'react';
import { CommentsPage } from './pages/comments-page.tsx';
import { MediaPage } from './pages/media-page.tsx';
import { PostsPage } from './pages/posts-page.tsx';
import { SettingsPage } from './pages/settings-page.tsx';
import { StatsPage } from './pages/stats-page.tsx';
import { TermsPage } from './pages/terms-page.tsx';
import { usePublishing } from './publish/publish-context.ts';
import { PublishProvider } from './publish/publish-provider.tsx';
import { useRoute } from './router.ts';

// Editör panelin en büyük parçasıdır; yalnızca yazı açılınca indirilir.
const PostEditorPage = lazy(async () => ({
  default: (await import('./pages/post-editor-page.tsx')).PostEditorPage,
}));

const SECTIONS = [
  { path: 'posts', label: 'Yazılar' },
  { path: 'pages', label: 'Sayfalar' },
  { path: 'comments', label: 'Yorumlar' },
  { path: 'stats', label: 'İstatistik' },
  { path: 'media', label: 'Görseller' },
  { path: 'terms', label: 'Kategoriler' },
  { path: 'settings', label: 'Ayarlar' },
] as const;

export function App() {
  return (
    <PublishProvider>
      <Shell />
    </PublishProvider>
  );
}

function Shell() {
  const route = useRoute();
  const section = route[0] ?? 'posts';
  const { busy, publish } = usePublishing();
  return (
    <>
      <a
        className="skip-link"
        href="#content"
        onClick={(event) => {
          // Adres çubuğundaki `#` yönlendirmeye ayrılmıştır.
          event.preventDefault();
          document.getElementById('content')?.focus();
        }}
      >
        İçeriğe geç
      </a>
      <header className="topbar">
        <nav aria-label="Yönetim">
          <ul>
            {SECTIONS.map(({ path, label }) => (
              <li key={path}>
                <a href={`#/${path}`} aria-current={section === path ? 'page' : undefined}>
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <button type="button" disabled={busy} onClick={() => void publish('rebuild')}>
          Siteyi yayınla
        </button>
      </header>
      <main id="content" tabIndex={-1}>
        <Suspense fallback={<p role="status">Yükleniyor…</p>}>
          <Page section={section} id={route[1]} />
        </Suspense>
      </main>
    </>
  );
}

function Page({ section, id }: { section: string; id: string | undefined }) {
  switch (section) {
    case 'posts':
    case 'pages': {
      const type = section === 'posts' ? 'post' : 'page';
      return id === undefined ? (
        <PostsPage key={type} type={type} />
      ) : (
        <PostEditorPage key={`${type}/${id}`} type={type} id={id === 'new' ? null : id} />
      );
    }
    case 'comments':
      return <CommentsPage />;
    case 'stats':
      return <StatsPage />;
    case 'media':
      return <MediaPage />;
    case 'terms':
      return <TermsPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <p>Sayfa bulunamadı.</p>;
  }
}
