import type { PostSeries } from '@cfblog/core';

/** Seçilen klasördeki bir dosya. */
export interface ImportFile {
  /** `/` ile ayrılmış yol. */
  readonly path: string;
  readonly file: Blob;
}

/** Bloga eklenmeye hazır bir yazı. */
export interface ImportedPost {
  readonly title: string;
  readonly slug: string;
  readonly excerpt: string;
  readonly contentMd: string;
  /** Bilinmiyorsa `null`. */
  readonly publishedAt: string | null;
  readonly isDraft: boolean;
  readonly categories: readonly string[];
  readonly tags: readonly string[];
  readonly series: PostSeries | null;
  readonly cover: ImportFile | null;
  readonly coverAlt: string;
  /** Anahtar: yazıda geçen adres. */
  readonly images: ReadonlyMap<string, ImportFile>;
  readonly warnings: readonly string[];
}

export interface ImportSource {
  readonly posts: readonly ImportedPost[];
  /** Okunamayan dosyalar ve nedenleri. */
  readonly errors: readonly string[];
}

/** Başka bir yerden yazı okuyan modül. */
export interface Importer {
  readonly name: string;
  readonly read: (files: readonly ImportFile[]) => Promise<ImportSource>;
}
