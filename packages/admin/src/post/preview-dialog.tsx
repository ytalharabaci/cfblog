import type { Post } from '@cfblog/core';
import { useCallback } from 'react';
import { container } from '../container.ts';
import { buildPreview } from '../publish/site-builder.ts';
import { colorMode } from '../ui/color-mode.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { LoadView } from '../ui/load-view.tsx';

export function PreviewDialog({ post, onClose }: { post: Post; onClose: () => void }) {
  const load = useCallback(async () => buildPreview(await container.api.siteData(), post), [post]);
  return <PreviewFrame load={load} onClose={onClose} />;
}

interface PreviewFrameProps {
  readonly load: () => Promise<string>;
  readonly onClose: () => void;
}

export function PreviewFrame({ load, onClose }: PreviewFrameProps) {
  return (
    <Dialog title="Önizleme" wide onClose={onClose}>
      <LoadView load={load}>
        {/* Boş `sandbox`: temanın scriptleri panelin içinde asla çalışmaz. */}
        {(html) => (
          <iframe className="preview" title="Önizleme" sandbox="" srcDoc={inColorMode(html)} />
        )}
      </LoadView>
    </Dialog>
  );
}

/** Sitenin renk scripti önizlemede çalışmaz; panelde seçili renk elle verilir. */
function inColorMode(html: string): string {
  const mode = colorMode();
  return mode === 'system' ? html : html.replace('<html', `<html data-theme="${mode}"`);
}
