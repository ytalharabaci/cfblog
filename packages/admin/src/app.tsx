import { lazy, Suspense, useEffect, useState } from 'react';
import { AppearancePage } from './pages/appearance-page.tsx';
import { CommentsPage } from './pages/comments-page.tsx';
import { MediaPage } from './pages/media-page.tsx';
import { PostsPage } from './pages/posts-page.tsx';
import { SettingsPage } from './pages/settings-page.tsx';
import { SetupPage } from './setup/setup-page.tsx';
import { StatsPage } from './pages/stats-page.tsx';
import { TermsPage } from './pages/terms-page.tsx';
import { usePublishing } from './publish/publish-context.ts';
import { PublishProvider } from './publish/publish-provider.tsx';
import { container } from './container.ts';
import { useRoute } from './router.ts';
import { ColorModePicker } from './ui/color-mode.tsx';
import { followSiteColors } from './ui/site-colors.ts';
import { UpdateNotice } from './ui/update-notice.tsx';
import { useLoad } from './ui/use-load.ts';

// Editör panelin en büyük parçasıdır; yalnızca yazı açılınca indirilir.
const PostEditorPage = lazy(async () => ({
  default: (await import('./pages/post-editor-page.tsx')).PostEditorPage,
}));

const ImportPage = lazy(async () => ({
  default: (await import('./pages/import-page.tsx')).ImportPage,
}));

const SECTIONS = [
  { path: 'posts', label: 'Yazılar' },
  { path: 'pages', label: 'Sayfalar' },
  { path: 'comments', label: 'Yorumlar' },
  { path: 'stats', label: 'İstatistik' },
  { path: 'media', label: 'Görseller' },
  { path: 'terms', label: 'Kategoriler' },
  { path: 'appearance', label: 'Görünüm' },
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
  const { state: setup } = useLoad(container.api.setup);
  const isNew = setup.status === 'ready' && setup.data.needed;
  const isWaiting = route.length === 0 && setup.status === 'loading';
  const section = route[0] ?? (isNew ? 'setup' : 'posts');
  const { busy, publish } = usePublishing();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    // Renkler yalnızca görünüştür; okunamazsa panel kendi renkleriyle çalışır.
    container.api
      .settings()
      .then(followSiteColors)
      .catch(() => undefined);
  }, []);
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
        <button
          type="button"
          className="menu-toggle"
          aria-expanded={menuOpen}
          aria-controls="menu"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <span aria-hidden="true">{menuOpen ? '✕' : '☰'}</span> Menü
        </button>
        <nav id="menu" aria-label="Yönetim" data-open={menuOpen}>
          <ul>
            {SECTIONS.map(({ path, label }) => (
              <li key={path}>
                <a
                  href={`#/${path}`}
                  aria-current={section === path ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <ColorModePicker />
        <a className="button site-link" href="/" target="_blank" rel="noreferrer">
          Siteyi aç
        </a>
        <button type="button" disabled={busy} onClick={() => void publish('rebuild')}>
          Siteyi yayınla
        </button>
      </header>
      <main id="content" tabIndex={-1}>
        {/* Editörde görünmez: güncelleme sayfayı yeniler. */}
        {route.length < 2 && section !== 'setup' && !isWaiting && <UpdateNotice />}
        <Suspense fallback={<p role="status">Yükleniyor…</p>}>
          {isWaiting ? <p role="status">Yükleniyor…</p> : <Page section={section} id={route[1]} />}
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
      if (type === 'post' && id === 'import') return <ImportPage />;
      return id === undefined ? (
        <PostsPage key={type} type={type} />
      ) : (
        <PostEditorPage key={`${type}/${id}`} type={type} id={id === 'new' ? null : id} />
      );
    }
    case 'setup':
      return <SetupPage />;
    case 'comments':
      return <CommentsPage />;
    case 'stats':
      return <StatsPage />;
    case 'media':
      return <MediaPage />;
    case 'terms':
      return <TermsPage />;
    case 'appearance':
      return <AppearancePage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <p>Sayfa bulunamadı.</p>;
  }
}
