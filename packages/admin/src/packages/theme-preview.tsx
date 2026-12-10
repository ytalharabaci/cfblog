import type { Post, SiteData } from '@cfblog/core';
import { useCallback } from 'react';
import { container } from '../container.ts';
import { PreviewFrame } from '../post/preview-dialog.tsx';
import { buildPreview } from '../publish/site-builder.ts';

/** Temanın, en son yazıyla nasıl görüneceği. */
export function ThemePreview({ data, onClose }: { data: SiteData; onClose: () => void }) {
  const load = useCallback(async () => buildPreview(data, await samplePost()), [data]);
  return <PreviewFrame load={load} onClose={onClose} />;
}

async function samplePost(): Promise<Post> {
  const { items } = await container.api.listPosts({ type: 'post', status: 'published' });
  const newest = items[0];
  if (newest) return container.api.getPost(newest.id);
  return {
    id: 'ornek',
    type: 'post',
    slug: 'ornek',
    title: 'Örnek yazı',
    excerpt: '',
    contentMd: 'Bu bir **örnek** yazıdır.\n\n## Alt başlık\n\n> Alıntı\n\n- Bir\n- İki',
    coverMediaId: null,
    status: 'published',
    publishedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    version: 1,
    commentsEnabled: null,
    likesEnabled: null,
    meta: {},
    termIds: [],
  };
}
