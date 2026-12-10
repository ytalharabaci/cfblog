import type { MarkedExtension, Token } from 'marked';

export interface TocEntry {
  readonly id: string;
  readonly text: string;
  readonly level: number;
}

export interface RenderedMarkdown {
  readonly html: string;
  readonly toc: readonly TocEntry[];
  /** Arama, özet ve okuma süresi için biçimsiz metin. */
  readonly plainText: string;
  readonly readingMinutes: number;
  /** En az bir içerik bloğu kullanılmış; sayfaya blok stili eklenir. */
  readonly usesBlocks: boolean;
  readonly islands: readonly Island[];
  /** Blokların ürettiği dosyalar (ör. diyagram). Anahtar: başında `/` olmayan yol. */
  readonly files: ReadonlyMap<string, string>;
}

/** Yayındaki sayfada çalışan küçük script ve ekranda göstereceği metinler. */
export interface Island {
  readonly name: string;
  readonly labels: Readonly<Record<string, string>>;
}

/**
 * Tarayıcıda DOMPurify ile sağlanır. Zorunlu bir bağımlılıktır; ham HTML'in
 * temizlenmeden yayınlanması bilinçli bir seçim olmadıkça mümkün olmamalıdır.
 */
export interface HtmlSanitizer {
  sanitize(html: string): string;
}

export interface ResolvedMedia {
  readonly src: string;
  readonly srcset: string;
  readonly width: number;
  readonly height: number;
}

/** `media:<id>` adresini yayındaki görsele çevirir. */
export type MediaResolver = (id: string) => ResolvedMedia;

/** Bir içerik bloğunun derleme tarafı. Editör tarafı `admin` paketindedir. */
export interface RenderBlock {
  readonly name: string;
  readonly island?: Island;
  /** Her yazı için bir kez çağrılır; asenkron işler `walkTokens` içinde yapılır. */
  extension(context: BlockContext): MarkedExtension;
}

/** Bloğun, işlenmekte olan yazıyla ilgili yapabildikleri. */
export interface BlockContext {
  /** Blok bu yazıda kullanıldı: sayfaya stili ve island'ı eklenir. */
  use(): void;
  /** Siteye dosya ekler, adresini döner. */
  addFile(name: string, extension: string, content: string): Promise<string>;
  /** Yazının sonuna HTML ekler (ör. dipnotlar). */
  appendAtEnd(html: (renderTokens: (tokens: Token[]) => string) => string): void;
}
