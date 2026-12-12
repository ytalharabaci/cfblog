import { mediaIdFromHref, slugify } from '@cfblog/core';
import { Marked, type Token, type Tokens } from 'marked';
import { escapeHtml } from '../html.ts';
import { coreFile } from '../site/core-file.ts';
import type { Registry } from '../registry.ts';
import { readingMinutes, tokensToPlainText } from './plain-text.ts';
import type {
  BlockContext,
  HtmlSanitizer,
  Island,
  MediaResolver,
  RenderBlock,
  RenderedMarkdown,
  TocEntry,
} from './types.ts';

export interface MarkdownRendererDeps {
  readonly sanitizer: HtmlSanitizer;
  readonly blocks?: Registry<RenderBlock>;
  readonly resolveMedia?: MediaResolver;
  /** Ekran okuyucuya kaydırılabilir tablo alanını tanıtan metin. */
  readonly tableLabel?: string;
}

const TOC_MAX_LEVEL = 3;
/** Metin sütunu (68ch) kadar; dar ekranda tam genişlik. */
const IMAGE_SIZES = '(min-width: 48rem) 44rem, 100vw';
/** Yan yana dizilen görseller sütunun bir kısmını kaplar; küçük kopya yeter. */
const ROW_IMAGE_SIZES = '(min-width: 48rem) 22rem, 50vw';

export function createMarkdownRenderer(
  deps: MarkdownRendererDeps,
): (markdown: string) => Promise<RenderedMarkdown> {
  const tableLabel = escapeHtml(deps.tableLabel ?? 'Tablo');

  return async (markdown) => {
    // Başlık kimlikleri ve görsel sırası belgeye özeldir; bu yüzden her seferinde yeni örnek.
    const toc: TocEntry[] = [];
    const usedIds = new Set<string>();
    let imageCount = 0;
    let inRow = false;

    const marked = new Marked({ gfm: true });
    marked.use({
      renderer: {
        heading({ tokens, depth }: Tokens.Heading) {
          const text = tokensToPlainText(tokens);
          const id = uniqueId(slugify(text) || 'bolum', usedIds);
          // Sayfanın tek h1'i yazı başlığıdır.
          const level = Math.max(2, depth);
          if (level <= TOC_MAX_LEVEL) toc.push({ id, text, level });
          return `<h${level} id="${id}">${this.parser.parseInline(tokens)}</h${level}>\n`;
        },
        image({ href, title, text }: Tokens.Image) {
          imageCount += 1;
          const loading =
            imageCount === 1 ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"';
          const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
          const source = imageSource(
            href,
            deps.resolveMedia,
            inRow ? ROW_IMAGE_SIZES : IMAGE_SIZES,
          );
          return `<img ${source} alt="${escapeHtml(text)}"${titleAttr} ${loading}>`;
        },
        // Ardışık satırlara yazılan görseller yan yana dizilir (logo, karşılaştırma).
        paragraph({ tokens }: Tokens.Paragraph) {
          if (!isImageRow(tokens)) return false;
          inRow = true;
          const html = this.parser.parseInline(tokens.filter((token) => token.type === 'image'));
          inRow = false;
          return `<p class="image-row">${html}</p>\n`;
        },
        // Geniş tablo sayfayı değil, kendi alanını kaydırsın.
        table(token: Tokens.Table) {
          return (
            `<div class="table-scroll" role="region" aria-label="${tableLabel}" tabindex="0">` +
            `${tableHtml(token, (cell) => this.parser.parseInline(cell.tokens))}</div>\n`
          );
        },
        code({ text, lang }: Tokens.Code) {
          const language = /^[\w+#-]+/.exec(lang ?? '')?.[0];
          const className = language ? ` class="language-${escapeHtml(language)}"` : '';
          return `<pre tabindex="0"><code${className}>${escapeHtml(text)}\n</code></pre>\n`;
        },
      },
    });

    const used = new Set<RenderBlock>();
    const files = new Map<string, string>();
    const endings: Parameters<BlockContext['appendAtEnd']>[0][] = [];
    // Çekirdekten sonra eklenir ki bloklar çekirdeğin çıktısını değiştirebilsin.
    for (const block of deps.blocks?.all() ?? []) {
      marked.use(
        block.extension({
          use: () => void used.add(block),
          async addFile(name, extension, content) {
            const { file, url } = await coreFile(name, extension, content);
            files.set(file, content);
            return url;
          },
          appendAtEnd: (html) => void endings.push(html),
        }),
      );
    }

    const tokens = marked.lexer(markdown);
    const { walkTokens } = marked.defaults;
    if (walkTokens) await Promise.all(marked.walkTokens(tokens, walkTokens) as unknown[]);
    const plainText = tokensToPlainText(tokens);

    const renderTokens = (list: Token[]) => marked.parser(list);
    const body = renderTokens(tokens);
    const end = endings.map((html) => html(renderTokens)).join('');
    return {
      html: deps.sanitizer.sanitize(body + end),
      toc,
      plainText,
      readingMinutes: readingMinutes(plainText),
      usesBlocks: used.size > 0,
      islands: [...used].map(({ island }) => island).filter((island): island is Island => !!island),
      files,
    };
  };
}

function isImageRow(tokens: readonly Token[]): boolean {
  let images = 0;
  for (const token of tokens) {
    if (token.type === 'image') images += 1;
    else if (!(token.type === 'br' || (token.type === 'text' && token.raw.trim() === '')))
      return false;
  }
  return images >= 2;
}

function imageSource(href: string, resolveMedia: MediaResolver | undefined, sizes: string): string {
  const id = mediaIdFromHref(href);
  if (id === null || !resolveMedia) return `src="${escapeHtml(href)}"`;
  const { src, srcset, width, height } = resolveMedia(id);
  return (
    `src="${escapeHtml(src)}" srcset="${escapeHtml(srcset)}" sizes="${sizes}" ` +
    `width="${width}" height="${height}"`
  );
}

function tableHtml(table: Tokens.Table, inline: (cell: Tokens.TableCell) => string): string {
  const row = (cells: readonly Tokens.TableCell[], tag: 'th' | 'td') => {
    const html = cells.map((cell) => {
      const align = cell.align ? ` align="${cell.align}"` : '';
      const scope = tag === 'th' ? ' scope="col"' : '';
      return `<${tag}${scope}${align}>${inline(cell)}</${tag}>`;
    });
    return `<tr>${html.join('')}</tr>`;
  };
  const body = table.rows.map((cells) => row(cells, 'td')).join('\n');
  return (
    `<table>\n<thead>\n${row(table.header, 'th')}\n</thead>\n` +
    (body ? `<tbody>\n${body}\n</tbody>` : '') +
    '</table>'
  );
}

function uniqueId(base: string, used: Set<string>): string {
  let id = base;
  for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
  used.add(id);
  return id;
}
