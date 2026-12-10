import type { Post } from '@cfblog/core';
import { useCallback } from 'react';
import { container } from '../container.ts';
import { buildPreview } from '../publish/site-builder.ts';
import { Dialog } from '../ui/dialog.tsx';
import { LoadView } from '../ui/load-view.tsx';

export function PreviewDialog({ post, onClose }: { post: Post; onClose: () => void }) {
  const load = useCallback(async () => buildPreview(await container.api.siteData(), post), [post]);
  return (
    <Dialog title="Önizleme" wide onClose={onClose}>
      <LoadView load={load}>
        {/* Boş `sandbox`: temanın scriptleri panelin içinde asla çalışmaz. */}
        {(html) => <iframe className="preview" title="Önizleme" sandbox="" srcDoc={html} />}
      </LoadView>
    </Dialog>
  );
}
