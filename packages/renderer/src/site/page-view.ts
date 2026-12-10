import type { CommentThread, SiteSettings } from '@cfblog/core';
import type { Island, TocEntry } from '../markdown/types.ts';
import type { ImageView } from './media-resolver.ts';
import type { CoreUrls } from './core-file.ts';
import type { Translate } from '../theme/theme-package.ts';

// Alan adları Liquid şablonlarında kullanıldığı için snake_case'tir.

export interface TermView {
  readonly name: string;
  readonly url: string;
  readonly taxonomy: string;
}

export interface PostCardView {
  readonly title: string;
  readonly url: string;
  readonly excerpt: string;
  readonly cover: ImageView | null;
  readonly author: string;
  readonly published_at: string | null;
  readonly updated_at: string;
  readonly reading_minutes: number;
  readonly terms: readonly TermView[];
}

export interface PostView extends PostCardView {
  readonly is_page: boolean;
  readonly content: string;
  readonly toc: readonly TocEntry[];
}

export interface PaginationView {
  readonly current: number;
  readonly total: number;
  readonly previous_url: string | null;
  readonly next_url: string | null;
}

export interface InteractionsView {
  readonly post_id: string;
  readonly comments: boolean;
  readonly likes: boolean;
  readonly threads: readonly CommentThread[];
  /** Sayfadaki yorumların en yeni onay tarihi; yorum yoksa boş. */
  readonly newest: string;
}

export interface PageView {
  readonly template: 'index' | 'post' | 'page' | 'archive' | 'search' | '404';
  readonly path: string;
  readonly page_title: string;
  readonly description: string;
  readonly noindex: boolean;
  readonly block_styles?: boolean;
  readonly islands?: readonly Island[];
  readonly post?: PostView;
  readonly interactions?: InteractionsView;
  /** Okunması sayılan sayfalarda bulunur. */
  readonly visit?: { readonly post_id: string; readonly since: string };
  readonly posts?: readonly PostCardView[];
  readonly term?: {
    readonly name: string;
    readonly description: string;
    readonly taxonomy: string;
  };
  readonly pagination?: PaginationView;
}

export interface NavigationGroup {
  /** Kategorisiz yazılarda boş. */
  readonly name: string;
  readonly url: string;
  readonly links: readonly { readonly title: string; readonly url: string }[];
}

/** Şablon etiketlerinin erişebildiği bilgiler. */
export interface PageContext {
  readonly view: PageView;
  readonly settings: SiteSettings;
  readonly t: Translate;
  /** Çekirdek dosyalarının adresleri; önizlemede script olmadığı için bulunmayabilir. */
  readonly core: CoreUrls | null;
  /** Eklentilerin sayfanın bu yerine eklediği HTML. */
  readonly slot: (name: string) => string;
}
