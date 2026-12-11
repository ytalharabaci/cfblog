import {
  type CreatePostInput,
  type Media,
  MEDIA_SCHEME,
  slugify,
  type Taxonomy,
  withSeries,
} from '@cfblog/core';
import { ApiError } from '../api/client.ts';
import type { AdminApi } from '../api/admin-api.ts';
import type { ProcessedImage } from '../media/image-processing.ts';
import { uploadProcessed } from '../media/upload-image.ts';
import type { ImportedPost, ImportFile } from './importer.ts';
import { replaceImages } from './markdown-images.ts';

const PARALLEL_UPLOADS = 4;
const MAX_TERMS = 20;

/** Görsel işleme; yalnızca tarayıcıda çalışır. */
export interface ImageProcessor {
  readonly image: (file: ImportFile, alt: string) => Promise<ProcessedImage>;
  /** Kapak ölçüsüne kırpar; görsel küçükse hata verir. */
  readonly cover: (file: ImportFile, alt: string) => Promise<ProcessedImage>;
}

export interface ImportOptions {
  /** `false` ise bütün yazılar taslak olur. */
  readonly publish: boolean;
  readonly now: Date;
  readonly onProgress: (done: number, total: number, title: string) => void;
}

export interface ImportReport {
  readonly added: number;
  readonly problems: readonly string[];
}

/** Yazıları tek tek ekler: biri eklenemezse diğerleri etkilenmez. */
export async function importPosts(
  api: AdminApi,
  processor: ImageProcessor,
  posts: readonly ImportedPost[],
  { publish, now, onProgress }: ImportOptions,
): Promise<ImportReport> {
  const terms = await createTermFinder(api);
  const problems: string[] = [];
  let added = 0;
  for (const [index, post] of posts.entries()) {
    onProgress(index, posts.length, post.title);
    const report = (message: string) => void problems.push(`${post.title}: ${message}`);
    post.warnings.forEach(report);
    try {
      const uploaded = await uploadImages(api, processor, post, report);
      const date = post.publishedAt;
      const isPublic =
        publish && !post.isDraft && (date === null || Date.parse(date) <= now.getTime());
      const input: CreatePostInput = {
        type: 'post',
        title: post.title,
        slug: post.slug,
        excerpt: post.excerpt,
        contentMd: replaceImages(post.contentMd, ({ href }) => {
          const media = uploaded.images.get(href);
          return media ? `${MEDIA_SCHEME}${media.id}` : null;
        }),
        coverMediaId: uploaded.cover?.id ?? null,
        status: isPublic ? 'published' : 'draft',
        publishedAt: date,
        termIds: await terms(post),
        meta: withSeries({}, post.series),
      };
      await api.createPost(input);
      added += 1;
    } catch (error) {
      // Oturum bittiyse kalan yazılar da eklenemez.
      if (error instanceof ApiError && error.code === 'unauthorized') throw error;
      report(error instanceof Error ? error.message : 'Eklenemedi.');
    }
  }
  onProgress(posts.length, posts.length, '');
  return { added, problems };
}

async function uploadImages(
  api: AdminApi,
  processor: ImageProcessor,
  post: ImportedPost,
  report: (message: string) => void,
) {
  const images = new Map<string, Media>();
  let cover: Media | null = null;
  const upload = async (path: string, process: () => Promise<ProcessedImage>) => {
    try {
      const processed = await process();
      return await uploadProcessed(api, processed);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      report(`${path}: ${error instanceof Error ? error.message : 'Görsel eklenemedi.'}`);
      return null;
    }
  };

  const alts = new Map<string, string>();
  replaceImages(post.contentMd, ({ href, alt }) => {
    if (alt) alts.set(href, alt);
    return null;
  });
  const queue = [...post.images];
  const work = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const [href, file] = item;
      const media = await upload(href, () => processor.image(file, alts.get(href) ?? ''));
      if (media) images.set(href, media);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_UPLOADS }, work));
  const { cover: file } = post;
  if (file) cover = await upload(file.path, () => processor.cover(file, post.coverAlt));
  return { images, cover };
}

/** Yazının kategori ve etiketlerini bulur, olmayanı oluşturur. */
async function createTermFinder(api: AdminApi) {
  const { terms } = await api.siteData();
  const ids = new Map(terms.map(({ taxonomy, slug, id }) => [`${taxonomy}/${slug}`, id]));
  const find = async (taxonomy: Taxonomy, name: string): Promise<string | null> => {
    const slug = slugify(name);
    if (slug === '') return null;
    const key = `${taxonomy}/${slug}`;
    const id = ids.get(key) ?? (await api.createTerm({ taxonomy, name: name.slice(0, 100) })).id;
    ids.set(key, id);
    return id;
  };
  return async ({ categories, tags }: ImportedPost): Promise<string[]> => {
    const found = new Set<string>();
    for (const name of categories) add(found, await find('category', name));
    for (const name of tags) add(found, await find('tag', name));
    return [...found].slice(0, MAX_TERMS);
  };
}

function add(set: Set<string>, id: string | null): void {
  if (id !== null) set.add(id);
}
