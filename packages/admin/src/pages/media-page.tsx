import { useCallback, useState } from 'react';
import { container } from '../container.ts';
import { MediaGrid } from '../media/media-grid.tsx';
import { MediaUpload } from '../media/media-upload.tsx';
import { ConfirmDialog } from '../ui/dialog.tsx';
import { LoadView } from '../ui/load-view.tsx';
import { errorMessage } from '../ui/use-load.ts';

const load = () => container.api.siteData();

export function MediaPage() {
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState('');

  const remove = useCallback(async (id: string, reload: () => void) => {
    setError('');
    try {
      await container.api.deleteMedia(id);
      reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  return (
    <>
      <div className="page-title">
        <h1>Görseller</h1>
      </div>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      <LoadView load={load}>
        {({ media }, reload) => (
          <>
            <MediaUpload onUploaded={reload} />
            <MediaGrid
              media={media}
              actionLabel="Sil"
              onAction={({ id }) => setDeleting(id)}
              emptyText="Henüz görsel yüklenmemiş."
            />
            {deleting !== null && (
              <ConfirmDialog
                title="Görseli sil"
                message="Görsel kalıcı olarak silinir. Bir yazıda kullanılıyorsa yayınlarken hata alırsınız."
                confirmLabel="Kalıcı olarak sil"
                onConfirm={() => void remove(deleting, reload)}
                onClose={() => setDeleting(null)}
              />
            )}
          </>
        )}
      </LoadView>
    </>
  );
}
